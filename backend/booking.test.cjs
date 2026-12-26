// Run with node --import tsx booking.test.cjs after installing mongodb-memory-server-core.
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
  await call(x,'/outgoing/'+a,undefined,404)
  await call(x,'/'+a+'/approve',undefined,404)
  assert.equal((await call(p,'/incoming?limit=1')).pagination.total,2)
  const results=await Promise.all([a,b].map(key=>call(p,'/'+key+'/approve',undefined,0)))
  const codes=results.map(v=>v.http)
  assert.deepEqual([...codes].sort(),[200,409])
  console.log('Parallel approvals',codes)
  assert.equal(await m.model('Booking').countDocuments({status:'confirmed'}),1)
  const [win,lose,org]=codes[0]===200?[a,b,r]:[b,a,x]
  assert.equal((await call(r,'/quote',input)).available,false)
  await call(r,'',input,409)
  await call(p,'/'+win+'/complete',undefined,409)
  const adjacent=await create({...input,startDate:date(win===a?10:12),endDate:date(15)})
  await call(p,'/'+adjacent+'/approve')
  await call(r,'/'+adjacent+'/cancel')
  await call(org,'/'+win+'/cancel')
  await call(p,'/'+lose+'/approve')
  await call(p,'/'+lose+'/approve',undefined,409)
  const other=await create({...input,startDate:date(20),endDate:date(22)})
  await resources.updateOne({_id:machine},{$set:{'pricing.daily':6000}})
  await call(p,'/'+other+'/approve',undefined,409)
  await call(p,'/'+other+'/reject')
  await resources.updateOne({_id:machine},{$set:{isUnderMaintenance:true}})
  await call(r,'/quote',input,404)
  console.log(checks,'HTTP checks passed')
 } finally {
  server?.close()
  await m.disconnect()
  await db.stop()
 }
}
test().catch(err=>{console.error(err);process.exitCode=1})
