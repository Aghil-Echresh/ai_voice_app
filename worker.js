const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const json = (data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...CORS}});
const validId = value => typeof value==="string" && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
const keyFor = id => `voice:v1:${id}`;
const HACKROUTER_URL = "https://api.hackrouter.ai/v1/chat/completions";
const DEFAULT_MODEL = "deepseek-v4.1-flash";

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:CORS});
    if(request.method==="GET" && url.pathname==="/") return json({
      ok:true,name:"AI Voice Worker",status:"online",memory:!!env.MEMORY,
      aiConfigured:!!env.HACKROUTER_KEY,provider:"HackRouter",
      model:env.AI_MODEL||DEFAULT_MODEL
    });
    if(!env.MEMORY) return json({ok:false,error:"MEMORY KV binding is not configured"},500);
    if(request.method==="GET" && url.pathname==="/api/memory") {
      const clientId=url.searchParams.get("clientId")||"";
      if(!validId(clientId)) return json({ok:false,error:"Valid clientId is required"},400);
      const data=await env.MEMORY.get(keyFor(clientId),"json")||{history:[]};
      return json({ok:true,history:data.history||[]});
    }
    if(request.method!=="POST") return json({ok:false,error:"Method not allowed"},405);
    try {
      const body=await request.json();
      const message=String(body.message||"").trim().slice(0,4000);
      if(!message) return json({ok:false,error:"پیام خالی است"},400);
      if(!validId(body.clientId)) return json({ok:false,error:"Valid clientId is required"},400);
      const key=keyFor(body.clientId);
      const saved=await env.MEMORY.get(key,"json")||{history:[]};
      const prior=(saved.history||[]).filter(x=>x&&(x.role==="user"||x.role==="assistant")&&typeof x.content==="string").slice(-18);
      const incoming=Array.isArray(body.history)?body.history.filter(x=>x&&(x.role==="user"||x.role==="assistant")&&typeof x.content==="string").slice(-12):[];
      const history=prior.length?prior:incoming.slice(0,-1);
      if(!env.HACKROUTER_KEY) return json({ok:false,error:"HACKROUTER_KEY secret must be configured in Cloudflare"},503);
      const messages=[
        {role:"system",content:"You are a helpful Persian-speaking voice assistant. Answer naturally, clearly and concisely in Persian. Use the user's previous conversation when relevant."},
        ...history,
        {role:"user",content:message}
      ];
      const response=await fetch(HACKROUTER_URL,{
        method:"POST",
        headers:{"Authorization":`Bearer ${env.HACKROUTER_KEY}`,"Content-Type":"application/json"},
        body:JSON.stringify({model:env.AI_MODEL||DEFAULT_MODEL,messages,temperature:0.7})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok) {
        console.error("HACKROUTER_API_ERROR",response.status,data?.error?.code||"unknown");
        return json({ok:false,error:data?.error?.message||"HackRouter API error",code:data?.error?.code||null},response.status);
      }
      const answer=data?.choices?.[0]?.message?.content?.trim();
      if(!answer) return json({ok:false,error:"پاسخ خالی از AI"},502);
      await env.MEMORY.put(key,JSON.stringify({history:[...history,{role:"user",content:message},{role:"assistant",content:answer}].slice(-20),updatedAt:new Date().toISOString()}));
      return json({ok:true,answer,model:data.model||env.AI_MODEL||DEFAULT_MODEL});
    } catch(e) {
      console.error("VOICE_WORKER_ERROR",e);
      return json({ok:false,error:"خطای داخلی Worker"},500);
    }
  }
};
