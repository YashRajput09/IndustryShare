// Isolated test database with synthetic users. No existing accounts are modified.
process.env.NODE_ENV="test"
process.env.JWT_SECRET=require("node:crypto").randomUUID()
const assert=require("node:assert/strict")
const express=require("express"),m=require("mongoose")
const {MongoMemoryServer}=require("mongodb-memory-server-core")
const router=require("./src/modules/admin/admin.routes.ts").default
const {generateToken}=require("./src/utils/jwt.ts")
async function run(){
 const db=await MongoMemoryServer.create({binary:{version:"7.0.24"},instance:{args:process.platform==="win32"?[]:["--nounixsocket"]}})
 let server
 try{
 await m.connect(db.getUri())
 const User=m.model("User"),Org=m.model("Organization"),Member=m.model("Membership"),Resource=m.model("Resource")
 const [admin,boss,staff]=await User.create(["Admin","Owner","Employee"].map((fullName,i)=>({fullName,email:"test"+i+"@example.test",password:"test-only",role:i?"user":"super_admin"})))
 const org=await Org.create({name:"Indore Steel",industryType:"Manufacturing",businessEmail:"contact@example.test",phoneNumber:"9876543210",address:{street:"Sector 1",city:"Indore",state:"MP",pincode:"452001"},createdBy:boss._id})
 await Member.create([{organization:org._id,user:boss._id,role:"owner"},{organization:org._id,user:staff._id,role:"resource_manager"}])
 const [r,archived]=[new m.Types.ObjectId(),new m.Types.ObjectId()]
 await Resource.collection.insertMany([r,archived].map((_id,i)=>({_id,name:"CNC Mill "+i,organization:org._id,status:i?"archived":"published"})))
 const token=u=>generateToken(String(u._id))
 const a=token(admin),b=token(boss),c=token(staff)
 const app=express()
 app.use(express.json(),require("cookie-parser")())
 app.use("/api/v1/admin",router)
 server=await new Promise(resolve=>{const s=app.listen(0,"127.0.0.1",()=>resolve(s))})
 const root="http://127.0.0.1:"+server.address().port+"/api/v1/admin"
 let checks=0
 async function send(path,code=200,auth=a,body,method=body?"PATCH":"GET"){
  const res=await fetch(root+path,{method,headers:{cookie:"token="+auth,"content-type":"application/json"},body:JSON.stringify(body)})
  const result=await res.json()
  assert.equal(res.status,code,path+" "+JSON.stringify(result))
  assert.equal(result.success,res.ok)
  checks++;return result
 }
 const orgPath="/organizations/"+org._id
 const request=(code,t=b)=>send(orgPath+"/request",code,t,{},"POST")
 const pending=async()=>(await send("/list/organizations?filter=pending")).items[0]
 await send("/stats",401,"")
 await send("/stats",403,b)
 assert.equal((await send("/access",200,c)).allowed,false)
 assert.equal((await send("/access")).allowed,true)
 assert.equal((await send("/stats")).users,3)
 await request(403,c)
 await request(200)
 await request(409)
 const first=await pending()
 const reject={status:"rejected",updatedAt:first.updatedAt}
 await send(orgPath,400,a,reject)
 await send(orgPath,403,b,{...reject,note:"Wrong email"})
 await send(orgPath,200,a,{...reject,note:"Correct the email"})
 assert.equal((await Org.findById(org._id).select("+verificationNote")).verificationNote,"Correct the email")
 await request(200)
 const accept={status:"verified",updatedAt:(await pending()).updatedAt}
 await send(orgPath,409,a,{...accept,updatedAt:first.updatedAt})
 const link=await Member.create({user:admin._id,organization:org._id,role:"owner"})
 await send(orgPath,403,a,accept)
 await Member.deleteOne({_id:link._id})
 await send(orgPath,200,a,accept)
 await send(orgPath,409,a,accept)
 await request(409)
 assert.equal((await send("/stats")).verified,1)
 const users=await send("/list/users?q=test")
 assert.equal(users.total,3)
 assert.ok(!JSON.stringify(users).includes("password"))
 await send("/list/users?page=0",400)
 await send("/users/"+admin._id,409,a,{active:false})
 const path="/users/"+staff._id
 await send(path,403,b,{active:false})
 await send(path,400,a,{active:false,role:"super_admin"})
 await send(path,200,a,{active:false})
 await send("/access",401,c)
 await send(path,200,a,{active:true})
 await send("/access",401,c)
 await new Promise(resolve=>setTimeout(resolve,1050))
 await send("/access",200,token(staff))
 const equipment="/resources/"+r
 await send(equipment,403,b,{hide:true})
 await send(equipment,200,a,{hide:true})
 assert.equal((await Resource.findById(r)).status,"archived")
 assert.equal((await send("/list/resources?filter=hidden")).items[0].adminHidden,true)
 await send("/resources/"+archived,409,a,{hide:false})
 await send(equipment,200,a,{hide:false})
 assert.equal((await Resource.findById(r)).status,"paused")
 assert.equal((await send("/stats")).hidden,0)
 console.log(checks,"admin HTTP checks passed")
 }finally{server?.close();await m.disconnect();await db.stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
