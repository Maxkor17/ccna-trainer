// Генератор тестових захоплень для тестів аналізатора реальних даних (pcap і pcapng)
const mac=s=>s.split(":").map(x=>parseInt(x,16)); const ip=s=>s.split(".").map(Number); const u16=n=>[n>>8&255,n&255]; const u32=n=>[n>>>24&255,n>>>16&255,n>>>8&255,n&255];
const eth=(d,s,t,p)=>[...mac(d),...mac(s),...u16(t),...p];
const ipv4=(s,d,pr,p,ttl=64)=>{ const L=20+p.length; return [0x45,0,...u16(L),0,1,0,0,ttl,pr,0,0,...ip(s),...ip(d),...p]; };
const udp=(sp,dp,p)=>[...u16(sp),...u16(dp),...u16(8+p.length),0,0,...p];
const tcp=(sp,dp,seq,fl)=>[...u16(sp),...u16(dp),...u32(seq),0,0,0,0,0x50,fl,0xff,0xff,0,0,0,0];
function dhcp(type,xid,ch,yi,srv){ const b=new Array(240).fill(0); b[0]=type===1||type===3?1:2; b[1]=1; b[2]=6; u32(xid).forEach((v,i)=>b[4+i]=v); ip(yi||"0.0.0.0").forEach((v,i)=>b[16+i]=v); mac(ch).forEach((v,i)=>b[28+i]=v); [0x63,0x82,0x53,0x63].forEach((v,i)=>b[236+i]=v);
  const o=[53,1,type]; if(srv) o.push(54,4,...ip(srv)); if(type===2) o.push(3,4,...ip("10.0.10.1"),1,4,255,255,255,0); o.push(255); return b.concat(o); }
const arp=(op,smac,sip,tip)=>[0,1,8,0,6,4,0,op,...mac(smac),...ip(sip),0,0,0,0,0,0,...ip(tip)];
const bpdu=(rp,rmac,cost,bp,bmac,tc)=>[0x42,0x42,0x03,0,0,0,0,tc?1:0,...u16(rp),...mac(rmac),...u32(cost),...u16(bp),...mac(bmac),0x80,1,0,0,20<<8&255,0,2,0,0x0f,0];
const llc=(p)=>p; const ospfHello=(rid,area,hello,dead,prio)=>{ const body=[255,255,255,0,...u16(hello),2,prio,...u32(dead),...ip("10.0.0.1"),0,0,0,0]; return [2,1,...u16(24+body.length),...ip(rid),...ip(area),0,0,0,0,0,0,0,0,0,0,0,0,...body]; };
function dns(id,qr,rc,name,an){ const q=[]; for(const l of name.split(".")){ q.push(l.length,...Buffer.from(l)); } q.push(0,0,1,0,1); const ans=an?[0xc0,12,0,1,0,1,0,0,0,60,0,4,...ip(an)]:[]; return [...u16(id),qr?0x81:1,qr?(0x80|rc):0,0,1,0,an?1:0,0,0,0,0,...q,...ans]; }
const snmp=comm=>[0x30,30,2,1,1,4,comm.length,...Buffer.from(comm),0xa0,0];
const BC="ff:ff:ff:ff:ff:ff", C1="00:11:22:33:44:01", C2="00:11:22:33:44:02", S1="00:aa:bb:cc:dd:01", S2="00:aa:bb:cc:dd:02", R="00:00:0c:00:00:01";
function frames(){ const F=[];
  F.push(eth(BC,C1,0x0800,ipv4("0.0.0.0","255.255.255.255",17,udp(68,67,dhcp(1,0x1111,C1)))));      // Discover без відповіді
  F.push(eth(BC,C2,0x0800,ipv4("0.0.0.0","255.255.255.255",17,udp(68,67,dhcp(1,0x2222,C2)))));
  F.push(eth(C2,S1,0x0800,ipv4("10.0.10.1","10.0.10.50",17,udp(67,68,dhcp(2,0x2222,C2,"10.0.10.50","10.0.10.1")))));
  F.push(eth(C2,S2,0x0800,ipv4("192.168.0.1","10.0.10.51",17,udp(67,68,dhcp(2,0x2222,C2,"192.168.0.100","192.168.0.1"))))); // rogue
  F.push(eth(BC,C1,0x0806,arp(2,C1,"10.0.10.20","10.0.10.1"))); F.push(eth(BC,C2,0x0806,arp(2,C2,"10.0.10.20","10.0.10.1"))); // конфлікт
  for(let i=0;i<4;i++) F.push(eth("01:80:c2:00:00:00",S1,38,bpdu(32769,S1,0,32769,S1,i>0)));
  F.push(eth("01:00:5e:00:00:05",R,0x0800,ipv4("10.0.0.1","224.0.0.5",89,ospfHello("1.1.1.1","0.0.0.0",10,40,1),1)));
  F.push(eth("01:00:5e:00:00:05","00:00:0c:00:00:02",0x0800,ipv4("10.0.0.2","224.0.0.5",89,ospfHello("2.2.2.2","0.0.0.0",5,20,1),1)));
  F.push(eth(R,C1,0x0800,ipv4("10.0.10.20","10.9.9.9",6,tcp(50000,443,1000,2)))); F.push(eth(R,C1,0x0800,ipv4("10.0.10.20","10.9.9.9",6,tcp(50000,443,1000,2))));
  F.push(eth(R,C1,0x0800,ipv4("10.0.10.20","10.0.0.1",6,tcp(50001,23,5000,2)))); F.push(eth(C1,R,0x0800,ipv4("10.0.0.1","10.0.10.20",6,tcp(23,50001,9000,0x12))));
  F.push(eth(R,C1,0x0800,ipv4("10.0.10.20","10.0.0.1",17,udp(50002,161,snmp("public")))));
  F.push(eth(R,C1,0x0800,ipv4("10.0.10.20","8.8.8.8",17,udp(50003,53,dns(7,false,0,"nosuch.example","")))));
  F.push(eth(C1,R,0x0800,ipv4("8.8.8.8","10.0.10.20",17,udp(53,50003,dns(7,true,3,"nosuch.example","")))));
  F.push(eth(C1,R,0x8100,[0,10,8,0,...ipv4("8.8.8.8","10.0.10.20",17,udp(53,50004,dns(8,true,0,"cisco.com","72.163.4.185")))]));
  return F; }
function pcap(F){ const h=Buffer.alloc(24); h.writeUInt32LE(0xa1b2c3d4,0); h.writeUInt16LE(2,4); h.writeUInt16LE(4,6); h.writeUInt32LE(65535,16); h.writeUInt32LE(1,20); const parts=[h]; F.forEach((f,i)=>{ const r=Buffer.alloc(16); r.writeUInt32LE(1700000000+i,0); r.writeUInt32LE(i*1000,4); r.writeUInt32LE(f.length,8); r.writeUInt32LE(f.length,12); parts.push(r,Buffer.from(f)); }); return Buffer.concat(parts); }
function pcapng(F){ const blk=(t,body)=>{ const pad=(4-body.length%4)%4; const L=12+body.length+pad; const b=Buffer.alloc(L); b.writeUInt32LE(t,0); b.writeUInt32LE(L,4); Buffer.from(body).copy(b,8); b.writeUInt32LE(L,L-4); return b; };
  const shb=Buffer.alloc(16); shb.writeUInt32LE(0x1a2b3c4d,0); shb.writeUInt16LE(1,4); shb.writeUInt16LE(0,6); shb.writeInt32LE(-1,8); shb.writeInt32LE(-1,12); const idb=Buffer.alloc(8); idb.writeUInt16LE(1,0); idb.writeUInt32LE(65535,4);
  const parts=[blk(0x0a0d0d0a,shb),blk(1,idb)]; F.forEach((f,i)=>{ const e=Buffer.alloc(20); const ts=BigInt(1700000000+i)*1000000n; e.writeUInt32LE(0,0); e.writeUInt32LE(Number(ts>>32n),4); e.writeUInt32LE(Number(ts&0xffffffffn),8); e.writeUInt32LE(f.length,12); e.writeUInt32LE(f.length,16); parts.push(blk(6,Buffer.concat([e,Buffer.from(f)]))); }); return Buffer.concat(parts); }
module.exports={frames,pcap,pcapng};
