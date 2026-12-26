// Run with node --import tsx booking.test.cjs after installing mongodb-memory-server-core.
process.env.NODE_ENV = 'test'
process.env.ENABLE_DEMO_PAYMENTS = 'true'
process.env.JWT_SECRET = require('node:crypto').randomUUID()
const assert = require('node:assert/strict')
const express = require('express'), m = require('mongoose')
const { MongoMemoryServer } = require('mongodb-memory-server-core')
const routes = require('./src/modules/booking/booking.routes.ts').default
const {generateToken} = require('./src/utils/jwt.ts')
const id = () => new m.Types.ObjectId()
const date = n => new Date(Date.now()+n*86400000).toISOString().slice(0,10)

async function test(){
 const db = await MongoMemoryServer.create({binary:{version:'7.0.24'},instance:{args:process.platform==='win32'?[]:['--nounixsocket']}})
 let server
 try {
  await m.connect(db.getUri(),{autoIndex:false})
  const [p,r,x,user,machine] = Array.from({length:5},id)
  await m.model('User').collection.insertOne({_id:user,isActive:true})
  await m.model('Organization').collection.insertMany([p,r,x].map(_id=>({_id,isActive:true})))
  await m.model('Membership').collection.insertMany([p,r,x].map((organization,i)=>({
    user,organization,isActive:true,role:['resource_manager','procurement_manager','owner'][i]
  })))
  const resources=m.model('Resource').collection
  await resources.insertOne({_id:machine,organization:p,name:'CNC',status:'published',isUnderMaintenance:false,
   pricing:{daily:5000,securityDeposit:10000},operatorAvailable:true,operatorCharges:500,deliveryAvailable:true,
   deliveryCharges:1500,minimumRentalDays:1,maximumRentalDays:30})
  const app=express()
  app.use(express.json(),require('cookie-parser')(),routes)
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve)})
  const root='http://127.0.0.1:'+server.address().port+'/organization/'
  const token=generateToken(String(user))
  let checks=0
  async function call(org,path,body,status=200,auth=true){
   const response=await fetch(root+org+path,{method:body?'POST':path.includes('incoming')||path.includes('outgoing')?'GET':'PATCH',
    headers:{'Content-Type':'application/json',cookie:auth?'token='+token:''},body:JSON.stringify(body)})
   const data=await response.json()
   if(status)assert.equal(response.status,status,path+' '+JSON.stringify(data))
   checks++
   return {...data,http:response.status}
  }
  async function calendar(day, expected=200, auth=true) {
   const url=root.replace('/organization/','/resources/')+machine+'/calendar?month='+day.slice(0,7)
   const res=await fetch(url,{headers:auth?{cookie:'token='+token}:{}})
   assert.equal(res.status,expected)
   checks++
   const result=await res.json()
   if(expected!==200)return
   assert.equal(result.month,day.slice(0,7))
   assert.ok(result.days.every(d=>Object.keys(d).sort().join(',')==='date,status'))
   return result.days.find(d=>d.date===day)?.status
  }
  await calendar(date(9),401,false)
  await calendar('2030-13',400)
  assert.equal(await calendar(date(-2)),'past')
  const input={resourceId:String(machine),startDate:date(5),endDate:date(10),operator:true,delivery:true}
  await call(r,'/quote',input,401,false)
  await call(p,'/quote',input,403)
  await call(r,'/quote',{...input,total:1},400)
  await call(r,'/quote',{...input,endDate:date(5)},400)
  await call(r,'/quote',{...input,endDate:date(40)},400)
  await call(r,'/quote',{...input,startDate:date(-1)},400)
  const q=await call(r,'/quote',input)
  assert.equal(q.cost.total,39000)
  assert.equal(q.cost.subtotal,29000)
  assert.equal(q.available,true)
  const create=async (body,org=r)=>(await call(org,'',body,201)).booking._id
  const a=await create(input), b=await create({...input,startDate:date(9),endDate:date(12)},x)
  assert.equal(await calendar(date(9)),'available')
  assert.equal((await call(r,'/outgoing/'+a)).booking.phase,'pending')
  await call(x,'/outgoing/'+a,undefined,404)
  await call(x,'/'+a+'/approve',undefined,404)
  assert.equal((await call(p,'/incoming?limit=1')).pagination.total,2)
  const pay=key=>'/'+key+'/demo-payment'
  await call(r,pay(a),{},409)
  await call(r,pay(a),{},401,false)
  await call(p,pay(a),{},403)
  await call(x,pay(a),{},404)
  const results=await Promise.all([a,b].map(key=>call(p,'/'+key+'/approve',undefined,0)))
  const codes=results.map(v=>v.http)
  assert.deepEqual([...codes].sort(),[200,409])
  console.log('Parallel approvals',codes)
  assert.equal(await m.model('Booking').countDocuments({status:'confirmed'}),1)
  const [win,lose,org]=codes[0]===200?[a,b,r]:[b,a,x]
  assert.equal((await call(r,'/quote',input)).available,false)
  await call(r,'',input,409)
  assert.equal(await calendar(date(9)),'booked')
  assert.equal(await calendar(date(win===a?10:12)),'available')
  assert.equal((await call(p,'/incoming/'+win)).booking.phase,'upcoming')
  await call(p,'/'+win+'/complete',undefined,409)
  const adjacent=await create({...input,startDate:date(win===a?10:12),endDate:date(15)})
  await call(p,'/'+adjacent+'/approve')
  const [charge,cancel]=await Promise.all([
    call(r,pay(adjacent),{},0),call(r,'/'+adjacent+'/cancel',undefined,0)])
  assert.ok([201,409].includes(charge.http))
  assert.ok([200,409].includes(cancel.http))
  if(cancel.http===409)await call(r,'/'+adjacent+'/cancel')
  const final=(await call(r,'/outgoing/'+adjacent)).booking
  assert.equal(final.status,'cancelled')
  assert.equal(final.demoPayment?.status,charge.http===201?'refunded':undefined)
  process.env.ENABLE_DEMO_PAYMENTS='false'
  await call(org,pay(win),{},403)
  process.env.ENABLE_DEMO_PAYMENTS='true'
  process.env.NODE_ENV='production'
  await call(org,pay(win),{},403)
  process.env.NODE_ENV='test'
  await call(org,pay(win),{amount:1},400)
  const attempts=await Promise.all([call(org,pay(win),{},0),call(org,pay(win),{},0)])
  assert.deepEqual(attempts.map(v=>v.http).sort(),[200,201])
  assert.equal(attempts[0].payment.reference,attempts[1].payment.reference)
  assert.equal(attempts[0].payment.amount,win===a?39000:28000)
  assert.equal((await call(p,'/incoming/'+win)).booking.demoPayment.status,'paid')
  await call(org,'/'+win+'/cancel')
  assert.equal(await calendar(date(9)),'available')
  const receipt=(await call(org,'/outgoing/'+win)).booking.demoPayment
  assert.equal(receipt.status,'refunded')
  assert.equal(receipt.refundedAmount,receipt.amount)
  await call(org,pay(win),{},409)
  assert.equal((await call(p,'/incoming/'+win)).booking.phase,'cancelled')
  await call(p,'/'+lose+'/approve')
  await call(p,'/'+lose+'/approve',undefined,409)
  const other=await create({...input,startDate:date(20),endDate:date(22)})
  await resources.updateOne({_id:machine},{$set:{'pricing.daily':6000}})
  await call(p,'/'+other+'/approve',undefined,409)
  await call(p,'/'+other+'/reject')
  const Booking=m.model('Booking')
  const {today}=require('./src/modules/booking/booking.service.ts')
  const now=today()
  const offset=n=>new Date(Date.parse(now)+n*86400000).toISOString().slice(0,10)
  const fixture={resource:machine,provider:p,renter:r,requestedBy:user,updatedBy:user,status:'confirmed'}
  const ended=id(),active=id()
  await Booking.collection.insertMany([
   {...fixture,_id:ended,startDate:offset(-2),endDate:now,reservedDays:[offset(-2),offset(-1)]},
   {...fixture,_id:active,startDate:now,endDate:offset(1),reservedDays:[now]}
  ])
  // Move only the isolated test fixture past the return date.
  await Booking.collection.updateOne({_id:active},{$set:{cost:q.cost}})
  await call(r,pay(active),{},201)
  await Booking.collection.updateOne({_id:active},{$set:{startDate:offset(-8),endDate:offset(-3),
   reservedDays:[-8,-7,-6,-5,-4].map(offset)}})
  const settled=(await call(p,'/'+active+'/complete')).booking.demoPayment
  assert.equal(settled.status,'deposit_returned')
  assert.equal(settled.refundedAmount,10000)
  await call(r,pay(active),{},409)
  const current=id()
  await Booking.collection.insertOne({...fixture,_id:current,startDate:now,endDate:offset(1),reservedDays:[now]})
  assert.equal((await call(p,'/incoming/'+current)).booking.phase,'in_progress')
  assert.equal((await call(p,'/incoming/'+ended)).booking.phase,'awaiting_completion')
  assert.equal((await call(p,'/'+ended+'/complete')).booking.phase,'completed')
  await call(p,'/'+ended+'/complete',undefined,409)
  assert.equal(await calendar(now),'booked')
  const firstNextMonth=new Date(now.slice(0,7)+'-01T00:00:00Z')
  firstNextMonth.setUTCMonth(firstNextMonth.getUTCMonth()+2)
  const first=firstNextMonth.toISOString().slice(0,10)
  const last=new Date(+firstNextMonth-86400000).toISOString().slice(0,10)
  const end=new Date(+firstNextMonth+86400000).toISOString().slice(0,10)
  const cross=await create({...input,startDate:last,endDate:end})
  await call(p,'/'+cross+'/approve')
  assert.equal(await calendar(last),'booked')
  assert.equal(await calendar(first),'booked')
  assert.equal(await calendar(end),'available')
  await resources.updateOne({_id:machine},{$set:{isUnderMaintenance:true}})
  await call(r,'/quote',input,404)
  assert.equal(await calendar(date(21)),'maintenance')
  await resources.updateOne({_id:machine},{$set:{status:'archived'}})
  await calendar(date(21),404)
  console.log(checks,'HTTP checks passed')
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
test().catch(err=>{console.error(err);process.exitCode=1})
