// Generate the public rewrite only after verifying the assigned Render hostname.
import { writeFile } from "node:fs/promises";
const origin=process.argv[2];
if(!/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(origin??"")){
  throw new Error("Provide the HTTPS origin of your Render service without a trailing slash.");
}
const config={
  framework:"vite",
  rewrites:[{source:"/api/:path*",destination:origin+"/api/:path*"}],
  headers:[{source:"/(.*)",headers:[
    {key:"X-Content-Type-Options",value:"nosniff"},
    {key:"Referrer-Policy",value:"no-referrer"},
    {key:"X-Frame-Options",value:"DENY"},
    {key:"Permissions-Policy",value:"camera=(), microphone=(), geolocation=()"}
  ]}]
};
await writeFile(new URL("../frontend/vercel.json",import.meta.url),JSON.stringify(config,null,2)+"\n");
