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
  await m.model('Organization').collection.insertMany([provider,renter].map(_id=>({_id,isActive:true})))
  await m.model('Membership').collection.insertMany([
   {user,organization:renter,role:'procurement_manager',isActive:true},
   {user,organization:provider,role:'resource_manager',isActive:true},
   {user:other,organization:provider,role:'owner',isActive:true},
   {user:other,organization:renter,role:'owner',isActive:true}
  ])
  const cold=oid(6)
  await m.model('Organization').collection.insertMany([{_id:cold,isActive:true},{_id:oid(7),isActive:false}])
  await m.model('Membership').collection.insertOne({user,organization:cold,role:'owner',isActive:true})
  const machine=(n,name,daily,rating,city='Indore',extra={})=>({
    _id:oid(n),organization:provider,name,status:'published',category:'manufacturing',
    pricing:{daily},minimumRentalDays:1,maximumRentalDays:30,averageRating:rating,totalReviews:5,
    isUnderMaintenance:false,address:{city},...extra})
  await Resource.collection.insertMany([
    machine(11,'CNC milling machine',6000,4.5,'Pithampur'),
    machine(12,'CNC milling machine',5000,4.2),
    machine(13,'Hydraulic press',3000,4.9),machine(14,'Hydraulic press',4200,4.4,'Dewas'),
    machine(15,'Laser cutter',4000,4.3),machine(16,'Laser cutter',4500,4.2),
    machine(17,'Diesel generator',2000,5),machine(18,'Diesel generator',2200,4.1),
    ...[{organization:renter},{organization:oid(7)},{status:'draft'},{status:'archived'},
      {isUnderMaintenance:true}].map((extra,i)=>machine(21+i,'CNC milling machine',1,5,'Indore',extra))
  ])
  await Booking.collection.insertMany([
    {resource:oid(11),renter,provider,status:'completed',endDate:'2025-01-05'},
    {resource:oid(17),renter,provider,status:'cancelled',endDate:'2025-01-06'},
    {resource:oid(12),renter:cold,provider,status:'confirmed',startDate:'2090-01-05',endDate:'2090-01-10'},
    {resource:oid(11),renter:cold,provider,status:'pending',startDate:'2090-01-05',endDate:'2090-01-10'}
  ])
  const app=express()
  app.use(express.json(),require('cookie-parser')())

  if(demo){
   // This loopback fixture has a temporary identity, no real credentials or login endpoint.
   const token=generateToken(String(user))
   app.use((req,res,next)=>{req.cookies.token=token;next()})
  }
  app.use('/api/v1/bookings',routes)
  await new Promise((resolve,reject)=>{
    server=app.listen(demo?5014:0,'127.0.0.1',resolve)
    server.once('error',reject)
  })
  const root='http://127.0.0.1:'+server.address().port+'/api/v1/bookings'
  if(demo){
    console.log('Recommendation demo ready on '+root+'. Press Ctrl+C to stop.')
    await new Promise(resolve=>process.once('SIGINT',resolve))
    return
  }
  let checks=0
  const get=async(query='',status=200,org=renter,auth=true)=>{
    const response=await fetch(root+'/organization/'+org+'/recommendations?'+query,
      {headers:auth?{cookie:'token='+generateToken(String(user))}:{}})
    const data=await response.json()
    assert.equal(response.status,status,query+' '+JSON.stringify(data))
    checks++
    return data
  }
  const ids=d=>d.recommendations.map(row=>Number(row.resourceId))
  await get('',401,renter,false)
  await get('',403,provider)
  await get('',403,oid(98))
  for(const query of ['q=x&similarTo='+oid(11),'maxDaily=-1','limit=21','startDate=2090-01-01',
    'startDate=2090-01-02&endDate=2090-01-01','startDate=2020-01-01&endDate=2020-01-02','similarTo=bad'])
    await get(query,400)
  await get('similarTo='+oid(23),404)
  assert.equal((await get('',200,cold)).mode,'discovery')
  assert.equal((await get()).mode,'personalized')
  assert.equal(ids(await get())[0],11)
  assert.deepEqual(ids(await get('similarTo='+oid(11)+'&limit=1')),[12])
  assert.deepEqual(ids(await get('q=CNC&maxDaily=5000')),[12])
  assert.deepEqual(ids(await get('q=CNC&maxDaily=4999')),[])
  assert.equal(ids(await get('q=CNC&city=Indore'))[0],12)
  assert.deepEqual(ids(await get('q=CNC&startDate=2090-01-06&endDate=2090-01-07')),[11])
  assert.equal((await get('q=CNC&startDate=2090-01-10&endDate=2090-01-12')).totalMatches,2)
  assert.equal((await get('q=CNC&startDate=2090-01-01&endDate=2090-01-05')).totalMatches,2)
  assert.equal((await get('startDate=2090-01-01&endDate=2090-03-01')).totalMatches,0)
  assert.deepEqual(ids(await get('q=nonexistent')),[])
  const all=await get('limit=20')
  assert.equal(all.totalMatches,8)
  assert.ok(all.recommendations.every(r=>r.score>=0 && r.score<=100))
  const baseline=all.recommendations.slice().sort((a,b)=>b.averageRating-a.averageRating)
    .map(m=>Number(m.resourceId))
  const labels=[['milling',[11,12]],['hydraulic',[13,14]],['laser',[15,16]],['generator',[17,18]]]
  let ranked=0, popular=0
  for(const [q,relevant] of labels){
    const top=ids(await get('q='+q+'&limit=2'))
    ranked+=top.filter(id=>relevant.includes(id)).length
    popular+=baseline.slice(0,2).filter(id=>relevant.includes(id)).length
    assert.deepEqual(top.sort(),relevant)
  }
  console.log(checks,'recommendation HTTP checks passed')
  console.log('Synthetic Precision@2, four literal searches. Hybrid:',ranked/8,'Rating baseline:',popular/8)
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
