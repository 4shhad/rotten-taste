import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
const editions=[
 ['a2','ONE WEEK','#1c2820'],['c3','SHOULDER ARMS','#c5ae81'],['a4','The Cameraman','#ecc253'],['d2','Miss Bluebeard','#213853'],['a0','THE NAVIGATOR','#892728'],['a3','Our Hospitality','#e6debb'],['c0',"A DOG’S LIFE",'#1e2329'],['e6','UNDERWORLD','#e4cb8d'],['a1','THE GENERAL','#a12e23']
]
function jacket(index:number,manager:T.LoadingManager,changed:()=>void){
 const [file,title,base]=editions[index],surface=document.createElement('canvas')
 surface.width=512;surface.height=512
 const ctx=surface.getContext('2d')
 if(!ctx)throw Error('Canvas unavailable')
 ctx.fillStyle=base;ctx.fillRect(0,0,512,512)
 ctx.fillStyle=[1,2,5,7].includes(index)?'#171719':'#fff8e8'
 ctx.font='bold italic 25px Arial';ctx.fillText('DVD',9,34)
 ctx.font=(index%2?'bold 32px Georgia':'bold 35px Arial')
 ctx.textAlign='center';ctx.fillText(title,260,36,347)
 ctx.font='13px monospace';ctx.fillText('0'+(index+1),489,32)
 const map=new T.CanvasTexture(surface);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
 new T.ImageLoader(manager).load('/room/'+file+'.jpg',img=>{
 ctx.save();ctx.translate(0,512);ctx.rotate(-Math.PI/2);ctx.drawImage(img,0,0,458,512);ctx.restore();map.needsUpdate=true;changed()
 })
 return map
}
export function cases(group:T.Object3D,manager:T.LoadingManager,changed:()=>void){
 const plastic=new T.MeshStandardMaterial({color:0x1a1c1d,roughness:.37})
 const shell=new RoundedBoxGeometry(.19,.014,.136,2,.0024)
 const edge=new T.PlaneGeometry(.182,.0118)
 const top=new T.PlaneGeometry(.183,.130)
 const uv=edge.getAttribute('uv'),uvTop=top.getAttribute('uv')
 for(let j=0;j<4;j++){uv.setY(j,.9+.1*uv.getY(j));uvTop.setY(j,.89*uvTop.getY(j))}
 for(let j=0;j<editions.length;j++){
 const item=new T.Group();group.add(item)
 item.position.set([.005,-.003,0,.002,-.007,.008,.01,-.004,.002][j],.0073+j*.0143,Math.cos(j*2.1)*.006)
 item.rotation.y=[.04,-.046,0,-.102,-.115,.086,.054,-.04,.145][j]
 const main=new T.Mesh(shell,plastic);main.castShadow=main.receiveShadow=true;item.add(main)
 const label=new T.MeshPhysicalMaterial({map:jacket(j,manager,changed),roughness:.46+.055*Math.sin(j*5),clearcoat:.54,clearcoatRoughness:.21})
 const spine=new T.Mesh(edge,label);spine.position.z=.0682;spine.receiveShadow=true;item.add(spine)
 const front=new T.Mesh(top,label);front.position.y=.0072;front.rotation.x=-Math.PI/2;front.receiveShadow=true;item.add(front)
 }
}
