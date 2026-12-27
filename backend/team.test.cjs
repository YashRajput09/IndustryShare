// Runs only against a disposable MongoDB instance.
process.env.NODE_ENV="test"
process.env.JWT_SECRET=require("node:crypto").randomUUID()
const assert=require("node:assert/strict")
const express=require("express"), m=require("mongoose")
const {MongoMemoryServer}=require("mongodb-memory-server-core")
const router=require("./src/modules/team/team.routes.ts").default
const {generateToken}=require("./src/utils/jwt.ts")
const {isAuthenticated}=require("./src/middlewares/auth.middleware.ts")
const {authorizeOrganization}=require("./src/middlewares/organization.middleware.ts")
async function run(){
 const db=await MongoMemoryServer.create({binary:{version:"7.0.24"},instance:{args:process.platform==="win32"?[]:["--nounixsocket"]}})
 let server
 try{
 await m.connect(db.getUri())
 const User=m.model("User"),Org=m.model("Organization"),Member=m.model("Membership")
 await Member.init()
 const [boss,worker,other,disabled]=await User.create(["CEO","Worker","Other","Disabled"].map((fullName,i)=>({fullName,email:"test"+i+"@example.test",password:"test-only",isActive:i!==3})))
 const [x,y]=[new m.Types.ObjectId(),new m.Types.ObjectId()]
 await Org.collection.insertMany([x,y].map(_id=>({_id,isActive:true,createdBy:boss._id})))
 const [owner,foreign]=await Member.create([{organization:x,user:boss._id,role:"owner"},{organization:y,user:other._id,role:"resource_manager"},{organization:y,user:boss._id,role:"owner"}])
 const app=express()
 app.use(express.json(),require("cookie-parser")())
 app.use("/teams",router)
 for(const role of ["resource_manager","procurement_manager"]){
  app.get("/check/:organizationId/"+role,isAuthenticated,authorizeOrganization(role),(_req,res)=>res.json({success:true}))
 }
 server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s))})
 const origin="http://127.0.0.1:"+server.address().port
 const token=u=>generateToken(String(u._id))
 const a=token(boss),b=token(worker)
 const base="/teams/"+x+"/members",check="/check/"+x+"/"
 let count=0
 async function send(method,path,body,expected,auth=a){
  const response=await fetch(origin+path,{method,headers:{"content-type":"application/json",cookie:"token="+auth},body:JSON.stringify(body)})
  const result=await response.json()
  assert.ok([expected].flat().includes(response.status),method+path+" "+response.status+" "+JSON.stringify(result))
  assert.equal(result.success,response.ok)
  count++;return {...result,code:response.status}
 }
 const resource={role:"resource_manager"}, procurement={role:"procurement_manager"}
 const add={email:worker.email.toUpperCase(),...resource}
 await send("GET",base,undefined,401,"")
 await send("GET",base,undefined,403,b)
 await send("POST",base,add,403,b)
 await send("POST",base,{...add,role:"owner"},400)
 await send("POST",base,{...add,email:disabled.email},404)
 await send("POST",base,{...add,email:"unknown@example.test"},404)
 await send("POST",base,{...add,email:boss.email},409)
 const results=await Promise.all([1,2].map(()=>send("POST",base,add,[201,409])))
 assert.deepEqual(results.map(r=>r.code).sort(),[201,409])
 const id=results.find(r=>r.code===201).memberId
 const url=base+"/"+id
 const list=await send("GET",base,undefined,200)
 assert.equal(list.members.length,2)
 assert.ok(!JSON.stringify(list.members).includes("password"))
 await send("GET",check+resource.role,undefined,200,b)
 await send("GET",check+procurement.role,undefined,403,b)
 await send("PATCH",url,procurement,403,b)
 await send("DELETE",url,{},403,b)
 await send("PATCH",url,{role:"owner"},400)
 await send("PATCH",url,{...resource,isActive:false},400)
 for(const target of [owner,foreign]){
  await send("PATCH",base+"/"+target._id,procurement,404)
  await send("DELETE",base+"/"+target._id,{},404)
 }
 await send("PATCH",url,procurement,200)
 await send("GET",check+resource.role,undefined,403,b)
 await send("GET",check+procurement.role,undefined,200,b)
 await send("DELETE",url,{},200)
 await send("GET",check+procurement.role,undefined,403,b)
 await send("PATCH",url,resource,404)
 assert.equal((await send("GET",base,undefined,200)).members.length,1)
 assert.equal((await send("POST",base,add,200)).memberId,id)
 await send("GET",check+resource.role,undefined,200,b)
 assert.equal(await Member.countDocuments({organization:x,user:worker._id}),1)
 assert.equal((await Member.findById(owner._id)).role,"owner")
 assert.equal((await Member.findById(foreign._id)).role,"resource_manager")
 console.log(count,"team HTTP checks passed")
 }finally{server?.close();await m.disconnect();await db.stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
