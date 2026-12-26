// Local-only, disposable MongoDB. Never opens the application's database.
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
   {user:other,organization:renter,role:'owner',isActive:true}
  ])
  await Resource.collection.insertOne({_id:resource,organization:provider,name:'Demo CNC',status:'published',
    averageRating:0,totalReviews:0,isUnderMaintenance:false})
  await Booking.collection.insertMany(['completed','completed','cancelled','confirmed','pending','rejected','completed']
    .map((status,i)=>({_id:oid(11+i),renter,provider,resource:i===6?oid(99):resource,requestedBy:user,
     updatedBy:user,status,startDate:'2025-01-0'+(i+1),endDate:'2025-01-0'+(i+2)})))
  const app=express()
  app.use(express.json(),require('cookie-parser')())
  if(demo){
   // This loopback fixture has a temporary identity, no real credentials or login endpoint.
   const token=generateToken(String(user))
   app.use((req,res,next)=>{req.cookies.token=token;next()})
  }
  app.use('/api/v1/bookings',routes)
  await new Promise((resolve,reject)=>{
    server=app.listen(demo?5012:0,'127.0.0.1',resolve)
    server.once('error',reject)
  })
  const root='http://127.0.0.1:'+server.address().port+'/api/v1/bookings'
  if(demo){
    console.log('Review sandbox ready on '+root+' (temporary test user). Press Ctrl+C to stop.')
    await new Promise(resolve=>process.once('SIGINT',resolve))
    return
  }
  let checks=0
  const call=async(method,n,body,expected,who=user,org=renter)=>{
   const path=method==='GET'?'/resources/'+resource+'/reviews?page=1&limit=1':
     '/organization/'+org+'/'+oid(n)+'/review'
   const res=await fetch(root+path,{method,body:JSON.stringify(body),
     headers:{'Content-Type':'application/json',cookie:who?'token='+generateToken(String(who)):''}})
   const data=await res.json()
   if(expected)assert.equal(res.status,expected,JSON.stringify(data))
   checks++
   return {...data,http:res.status}
  }
  const verify=async(total,avg)=>{
   const doc=await Resource.findById(resource).lean()
   const list=await call('GET',0,undefined,200)
   assert.deepEqual([doc.totalReviews,doc.averageRating,list.totalReviews,list.averageRating],[total,avg,total,avg])
   assert.equal(list.reviews.length,Math.min(total,1))
   if(total)assert.deepEqual(Object.keys(list.reviews[0]).sort(),['comment','createdAt','rating','updatedAt','verifiedRental'])
  }
  const body={rating:5,comment:'Clean cuts'}
  await call('POST',11,body,401,null)
  await call('POST',11,body,403,user,provider)
  await call('POST',11,body,403,other)
  for(const n of [13,14,15,16])await call('POST',n,body,409)
  for(const rating of [0,6,3.5,'5'])await call('POST',11,{rating},400)
  await call('POST',11,{...body,resource},400)
  await call('POST',17,body,404)
  assert.equal((await Booking.findById(oid(17))).review,undefined)
  await verify(0,0)
  const race=await Promise.all([1,2].map(()=>call('POST',11,body,0)))
  assert.deepEqual(race.map(x=>x.http).sort(),[201,409])
  await verify(1,5)
  await call('POST',12,{rating:2},201)
  await verify(2,3.5)
  await call('PATCH',11,{rating:4},403,other)
  await call('DELETE',11,undefined,403,other)
  await call('PATCH',11,{},400)
  assert.equal((await call('PATCH',11,{rating:4},200)).review.comment,'Clean cuts')
  await verify(2,3)
  await call('DELETE',11,undefined,200)
  await verify(1,2)
  await call('DELETE',11,undefined,404)
  await call('DELETE',12,undefined,200)
  await verify(0,0)
  await Promise.all([call('POST',11,body,201),call('POST',12,{rating:4},201)])
  await verify(2,4.5)
  console.log(checks,'review HTTP checks passed')
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
run().catch(error=>{console.error(error);process.exitCode=1})
