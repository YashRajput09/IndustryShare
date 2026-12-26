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
  await Resource.collection.insertOne({_id:resource,organization:provider,name:'Demo CNC',status:'published',
    pricing:{daily:6000,securityDeposit:15000},minimumRentalDays:1,maximumRentalDays:30,averageRating:0,totalReviews:0,isUnderMaintenance:false})
  await Booking.collection.insertMany(['completed','completed','cancelled','confirmed','pending','rejected','completed']
    .map((status,i)=>({_id:oid(11+i),renter,provider,resource:i===6?oid(99):resource,requestedBy:user,
     updatedBy:user,status,startDate:'2025-01-0'+(i+1),endDate:'2025-01-0'+(i+2)})))
  const app=express()
  app.use(express.json(),require('cookie-parser')())
  const request={resourceId:String(resource),startDate:'2090-01-01',endDate:'2090-01-06'}
  if(demo){
   // This loopback fixture has a temporary identity, no real credentials or login endpoint.
   const token=generateToken(String(user))
   app.use((req,res,next)=>{req.cookies.token=token;next()})
  }
  app.use('/api/v1/bookings',routes)
  await new Promise((resolve,reject)=>{
    server=app.listen(demo?5013:0,'127.0.0.1',resolve)
    server.once('error',reject)
  })
  const root='http://127.0.0.1:'+server.address().port+'/api/v1/bookings'
  if(demo){
    const init=await fetch(root+'/organization/'+renter,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request)})
    assert.equal(init.status,201)
    console.log('Notification sandbox ready on '+root+' (temporary test user). Press Ctrl+C to stop.')
    await new Promise(resolve=>process.once('SIGINT',resolve))
    return
  }
  let checks=0
  async function call(org,path='',method='GET',body,expected=200,who=user){
    const res=await fetch(root+'/organization/'+org+path,{method,body:JSON.stringify(body),
      headers:{'Content-Type':'application/json',cookie:who?'token='+generateToken(String(who)):''}})
    const data=await res.json()
    assert.equal(res.status,expected,path+' '+JSON.stringify(data))
    checks++
    return data
  }
  const inbox='/notifications'
  const list=(org,who=user)=>call(org,inbox,'GET',undefined,200,who)
  const patch=(org,url,status=200)=>call(org,url,'PATCH',undefined,status)
  const create=async()=>{
    const b=(await call(renter,'','POST',request,201)).booking
    assert.ok(!('events' in b))
    return '/'+b._id
  }
  await call(provider,inbox,'GET',undefined,401,null)
  await call(oid(99),inbox,'GET',undefined,403)
  await call(provider,inbox+'?limit=0','GET',undefined,400)
  assert.equal((await list(provider)).unreadCount,0)
  const b=await create()
  const first=(await list(provider)).notifications[0]
  assert.equal(first.kind,'requested')
  assert.ok(!('readBy' in first))
  assert.equal((await list(renter)).unreadCount,0)
  const url=inbox+'/'+first._id+'/read'
  await patch(renter,url,404)
  await patch(provider,url)
  await patch(provider,url)
  assert.equal((await list(provider)).unreadCount,0)
  assert.equal((await list(provider,other)).unreadCount,1)
  await patch(provider,b+'/approve')
  assert.equal((await list(renter)).notifications[0].kind,'approved')
  await call(renter,b+'/demo-payment','POST',{},201)
  await call(renter,b+'/demo-payment','POST',{})
  assert.equal((await list(provider)).unreadCount,1)
  assert.equal((await list(provider)).notifications[0].kind,'paid')
  await patch(renter,b+'/cancel')
  assert.equal((await list(provider)).notifications[0].kind,'cancelled')
  assert.equal((await list(renter)).notifications[0].kind,'refunded')
  const page=await call(provider,inbox+'?unread=true&limit=1')
  assert.equal(page.pagination.total,2)
  assert.equal(page.notifications.length,1)
  await patch(provider,inbox+'/read-all')
  assert.equal((await list(provider)).unreadCount,0)
  assert.equal((await list(provider,other)).unreadCount,3)
  assert.equal((await list(renter)).unreadCount,2)
  const next=await create()
  await patch(provider,next+'/reject')
  assert.equal((await list(renter)).notifications[0].kind,'rejected')
  await patch(provider,'/'+oid(14)+'/complete')
  assert.equal((await list(renter)).notifications[0].kind,'completed')
  const review='/'+oid(11)+'/review'
  await call(renter,review,'POST',{rating:5},201)
  await call(renter,review,'PATCH',{rating:4})
  await call(renter,review,'DELETE')
  assert.deepEqual((await list(provider)).notifications.slice(0,3).map(n=>n.kind),
    ['review_deleted','review_edited','reviewed'])
  assert.ok(!('events' in (await call(provider,'/incoming'+b)).booking))
  console.log(checks,'notification HTTP checks passed')
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
