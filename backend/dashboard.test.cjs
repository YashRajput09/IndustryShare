// Local-only, disposable MongoDB. Never opens the application's database.
process.env.ENABLE_DEMO_PAYMENTS='true'
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = require('node:crypto').randomUUID()
const assert = require('node:assert/strict')
const express = require('express'), m = require('mongoose')
const { MongoMemoryReplSet } = require('mongodb-memory-server-core')
const routes = require('./src/modules/booking/booking.routes.ts').default
const { generateToken } = require('./src/utils/jwt.ts')
const demo = process.argv.includes('--demo')
const oid = n => new m.Types.ObjectId(String(n).padStart(24,'0'))

async function run(){
 const db = await MongoMemoryReplSet.create({binary:{version:'7.0.24'},
  instanceOpts:[{args:process.platform==='win32'?[]:['--nounixsocket']}],
  replSet:{count:1,storageEngine:'wiredTiger'}})
 let server
 try {
  await m.connect(db.getUri())
  const [renter,provider,resource,user,other] = [1,2,3,4,5].map(oid)
  const Booking=m.model('Booking'), Resource=m.model('Resource')
  await Promise.all(m.modelNames().map(name=>m.model(name).init()))
  await m.model('User').collection.insertMany([user,other].map(_id=>({_id,email:String(_id)+'@example.test',isActive:true})))
  const empty=oid(6),third=oid(7)
  await m.model('Organization').collection.insertMany([provider,renter,empty,third].map(_id=>({_id,isActive:true})))
  await m.model('Membership').collection.insertMany([
    ...[provider,renter,empty].map(organization=>({user,organization,role:'owner',isActive:true})),
    {user:other,organization:provider,role:'resource_manager',isActive:true}
  ])
  const machine=(n,name,status,averageRating=0,totalReviews=0)=>({_id:oid(n),organization:provider,name,
    createdAt:new Date('2025-01-01'),status,averageRating,totalReviews,isUnderMaintenance:false})
  await Resource.collection.insertMany([
    machine(3,'CNC Mill','published',4.5,6),
    {...machine(8,'Laser Cutter','published',4.8,3),createdAt:new Date('2026-12-16T18:30:00Z')},
    machine(9,'Lathe','draft'),machine(10,'Drill','archived'),
    {...machine(11,'Crane','paused'),isUnderMaintenance:true},
    {...machine(12,'Other company','published',5,10),organization:third}
  ])
  function row(n,status,startDate,endDate,subtotal,paidAt,refund,refundAt){
    return {_id:oid(n),resource,provider,renter,status,startDate,endDate,cost:{subtotal,deposit:15000,total:subtotal+15000},
      reservedDays:status==="confirmed"?Array.from({length:(Date.parse(endDate)-Date.parse(startDate))/86400000},(_,i)=>new Date(Date.parse(startDate)+i*86400000).toISOString().slice(0,10)):[],
      updatedAt:new Date('2026-12-'+String(n-10)+'T11:00Z'),
      ...(paidAt?{demoPayment:{status:refund||'paid',paidAt:new Date(paidAt),amount:subtotal+15000,
        ...(refundAt?{refundedAt:new Date(refundAt)}:{})}}:{})}
  }
  await Booking.collection.insertMany([
    {...row(21,'completed','2026-11-29','2026-12-04',30000,'2026-11-30T18:30Z','deposit_returned','2026-12-04'),
      events:[{audience:'provider',readBy:[]},{audience:'provider',readBy:[user]},{audience:'renter',readBy:[]}]},
    row(22,'confirmed','2026-12-29','2027-01-03',30000,'2026-12-23'),
    row(23,'cancelled','2026-12-05','2026-12-10',10000,'2026-11-22','refunded','2026-12-02'),
    row(24,'pending','2026-12-07','2026-12-11',20000),
    row(25,'rejected','2026-12-10','2026-12-14',20000),
    {...row(26,'completed','2026-12-20','2026-12-22',16000,'2026-12-15'),resource:oid(8)},
    {...row(27,'confirmed','2026-12-05','2026-12-08',6000,'2026-12-01'),resource:oid(12),provider:third,renter:provider},
    {...row(28,'confirmed','2026-12-15','2026-12-19',100000,'2026-12-01'),resource:oid(12),provider:third},
    row(29,'cancelled','2026-12-10','2026-12-13',2000,'2026-12-03','refunded','2026-12-04')
  ])
  const app=express()
  app.use(express.json(),require('cookie-parser')())
  if(demo){
    const token=generateToken(String(user))
    app.use((req,res,next)=>{req.cookies.token=token;next()})
  }
  app.use('/api/v1/bookings',routes)
  await new Promise((resolve,reject)=>{
    server=app.listen(demo?5015:0,'127.0.0.1',resolve)
    server.once('error',reject)
  })
  const root='http://127.0.0.1:'+server.address().port+'/api/v1/bookings/organization/'
  if(demo){
    console.log('Dashboard demo ready on '+root+' (temporary test owner). Press Ctrl+C to stop.')
    await new Promise(resolve=>process.once('SIGINT',resolve))
    return
  }
  let checks=0
  async function get(org=provider,query='month=2026-12',code=200,who=user){
    const res=await fetch(root+org+'/dashboard?'+query,{headers:who?{cookie:'token='+generateToken(String(who))}:{}})
    const d=await res.json()
    assert.equal(res.status,code,JSON.stringify(d))
    checks++
    return d
  }
  await get(provider,'',401,null)
  await get(provider,'',403,other)
  await get(third,'',403)
  for(const query of ['month=2026-13','month=12','months=0','months=13','user=test'])await get(provider,query,400)
  const d=await get()
  assert.deepEqual(d.inventory,{total:5,published:2,draft:1,paused:1,archived:1,maintenance:1})
  assert.deepEqual(d.incoming,{total:7,pending:1,confirmed:1,completed:2,cancelled:2,rejected:1})
  assert.equal(d.outgoing.total,1)
  assert.equal(d.unreadCount,1)
  assert.equal(d.recent.length,5)
  assert.equal(d.recent[0].bookingId,String(oid(29)))
  assert.ok(!JSON.stringify(d.recent).includes(String(oid(28))))
  assert.equal(d.demoCashFlow.monthly.length,6)
  assert.deepEqual(d.demoCashFlow.selected,{month:'2026-12',earnings:66000,expenses:6000,net:60000})
  assert.equal(d.demoCashFlow.monthly[4].earnings,10000)
  assert.equal(d.scheduledUtilization.capacityDays,46)
  assert.equal(d.scheduledUtilization.bookedDays,8)
  assert.equal(d.scheduledUtilization.percent,17.39)
  assert.equal(d.mostBooked[0].bookings,2)
  assert.equal(d.topRated[0].name,'Laser Cutter')
  const jan=await get(provider,'month=2027-01&months=2')
  assert.deepEqual(jan.rentalStarts, [
    {month:'2026-12',incoming:2,outgoing:1},
    {month:'2027-01',incoming:0,outgoing:0}
  ])
  assert.deepEqual(d.rentalStarts.at(-2),{month:'2026-11',incoming:1,outgoing:0})
  assert.equal(jan.scheduledUtilization.bookedDays,2)
  assert.equal(jan.demoCashFlow.monthly.length,2)
  const nov=await get(provider,'month=2026-11')
  assert.equal(nov.scheduledUtilization.bookedDays,2)
  assert.equal(nov.scheduledUtilization.capacityDays,30)
  const zero=await get(empty)
  assert.equal(zero.scheduledUtilization.percent,0)
  assert.equal(zero.demoCashFlow.selected.net,0)
  assert.equal(zero.incoming.total,0)
  assert.ok(zero.rentalStarts.every(r=>!r.incoming && !r.outgoing))
  const rent=await get(renter)
  assert.equal(rent.demoCashFlow.selected.expenses,166000)
  assert.equal(rent.unreadCount,1)
  assert.equal((await get(provider,'months=12')).demoCashFlow.monthly.length,12)
  console.log(checks,'dashboard HTTP checks passed')
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
