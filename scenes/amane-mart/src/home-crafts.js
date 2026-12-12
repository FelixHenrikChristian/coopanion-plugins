import * as THREE from 'three';

// Printed on the washi in the headboard and on the reverse of the TV stand.
// All ink, foil, fibre and dye are generated once, with no network assets.
function randomStream(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function disc(c,x,y,r,color){
  c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fill();
}
function ink(c,color,width,...points){
  c.lineCap='round';c.lineJoin='round';c.lineWidth=width;c.strokeStyle=color;
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.stroke();
}
function pigment(c,w,h,seed=74){
  const rand=randomStream(seed);
  c.save();
  for(let i=0;i<w*h/19;i++){
    c.fillStyle=i%2?'rgba(63,24,16,.072)':'rgba(255,239,181,.13)';
    c.fillRect(rand()*w,rand()*h,2+rand()*6,.6+rand());
  }
  c.restore();
}
function canvasPrint(name,w,h,paint){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  paint(canvas.getContext('2d'),w,h);
  const texture=new THREE.CanvasTexture(canvas);texture.name=name;
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  return texture;
}

function moonBay(c,w,h){
  c.save();c.scale(w/800,h/800);
  const rng=randomStream(252);
  const sky=c.createLinearGradient(0,0,0,800);
  for(const [y,tint] of [[0,'#264762'],[.24,'#687a7e'],[.45,'#ecae64'],[.58,'#ffda8b'],[.67,'#92a7a1'],[1,'#29445b']])sky.addColorStop(y,tint);
  c.fillStyle=sky;c.fillRect(0,0,800,800);
  for(let i=0;i<67;i++)disc(c,rng()*800,20+245*rng(),rng()*1.6+.47,'#f5dba9');
  const aureole=c.createRadialGradient(489,258,103,489,258,238);
  aureole.addColorStop(0,'rgba(255,212,113,.54)');aureole.addColorStop(1,'rgba(255,169,74,0)');
  disc(c,489,258,238,aureole);disc(c,489,258,115,'#fff6c2');
  // Fine horizontal ribbons of gold cloud, then the distant snowy summit.
  for(const [x,y,d] of [[628,187,231],[318,345,210],[118,267,184],[573,301,264],[596,324,243],[163,221,166]]){
    for(let i=0;i<4;i++){
      const a=x+(rng()-.5)*64;ink(c,'rgba(251,209,126,.86)',rng()*6+2,a,y-i*7,a+rng()*d,y-i*7);
    }
  }
  c.fillStyle='#647d86';c.beginPath();c.moveTo(-12,478);c.quadraticCurveTo(130,424,253,302);
  c.lineTo(279,300);c.lineTo(303,305);c.quadraticCurveTo(412,420,645,472);c.closePath();c.fill();
  c.fillStyle='#ffdf9f';c.beginPath();c.moveTo(170,378);c.lineTo(253,302);c.lineTo(279,300);c.lineTo(303,305);
  for(const [x,y] of [[377,366],[343,351],[355,371],[316,346],[321,366],[290,334],[279,349],[263,336],[223,380],[229,355]])c.lineTo(x,y);
  c.fill();
  for(const [phase,y,col] of [[2,418,'#617e82'],[.3,454,'#395e6c'],[1.1,498,'#23465a']]){
    c.beginPath();c.moveTo(0,y+36);
    for(let x=-6;x<=809;x+=7){
      c.lineTo(x,y+22*Math.sin(.012*x+phase)+11*Math.sin(.031*x+phase)+rng()*6);
    }
    c.lineTo(820,y+43);c.lineTo(0,y+43);c.closePath();c.fillStyle=col;c.fill();
  }
  for(let i=0;i<270;i++){
    const y=540+250*rng(),x=820*rng(),width=rng()*64;
    ink(c,Math.abs(x-457)<55+rng()*38?'#ffce7b':i%2?'#739596':'#48717f',1.2+rng()*4,x,y,x+width,y);
  }
  for(let i=0;i<43;i++){
    const x=rng()*800;
    c.fillStyle=i%4?'#ffe8b1':'#d75b37';c.fillRect(x,521+10*rng(),2+rng()*4,4);
  }
  // Shrine gate across the water and a pair of wild geese.
  const lacquer='#b24222';
  for(const x of [518,618]){
    ink(c,lacquer,13,x,472,x+(x===518?-8:8),610);ink(c,'#273843',16,x+(x===518?-8:8),590,x+(x===518?-8:8),610);
  }
  ink(c,lacquer,12,486,509,650,509);ink(c,lacquer,17,480,463,510,470,625,470,658,463);
  ink(c,'#303a3f',11,470,452,506,461,631,461,666,452);ink(c,lacquer,18,568,478,568,503);
  for(const [x,y,d] of [[441,248,1],[504,225,.68],[532,196,.48]]){
    ink(c,'#464041',4*d,x-26*d,y-9*d,x-8*d,y-5*d,x,y+3*d,x+6*d,y-6*d,x+15*d,y-11*d);
  }
  const dark='#122d36';
  ink(c,dark,34,65,794,109,639,209,538,207,434,248,393);
  ink(c,dark,15,200,550,296,529,339,489);ink(c,dark,22,204,478,155,461,111,398);
  for(const [x,y,s] of [[247,369,87],[115,400,90],[197,434,71],[329,489,87],[112,520,111],[678,637,94],[54,601,116],[330,756,105],[227,710,91],[736,586,94]]){
    for(let i=0;i<32;i++){
      const r=rng()*.22*s+.09*s,dx=(rng()-.5)*s*2;
      disc(c,x+dx,y+(dx*dx/s)*.27-rng()*s*.31,r,i%7===0?'#275048':dark);
    }
  }
  c.fillStyle=dark;c.beginPath();c.moveTo(0,591);c.quadraticCurveTo(548,812,813,567);c.lineTo(820,835);c.lineTo(0,835);c.fill();
  pigment(c,800,800);c.restore();
}

// A cedar moon screen grows out of the headboard. Both faces are finished:
// the back of the bed is visible whenever the hall partition is cut away.
export function moonScreen(k,bed){
  const wood='#663c29',gold='#daa25a',y=1.367,z=-1.061;
  for(const side of [-1,1]){
    k.box(bed,.831*side,1.269,z,.054,1.384,.077,wood);
    k.box(bed,.831*side,1.955,z,.062,.018,.080,gold);
    for(let i=0;i<4;i++)k.box(bed,side*(.58+i*.062),1.359,z,.023,1.15,.036,i%2?'#ac7142':'#885432');
    for(const h of [.947,1.745])k.box(bed,.677*side,h,z,.296,.024,.041,'#825334');
  }
  k.box(bed,0,1.985,z,1.754,.052,.096,wood);
  k.box(bed,0,1.95,z,1.604,.014,.054,gold);
  k.box(bed,0,.839,z,1.68,.057,.076,wood);
  const painting=canvasPrint('Moonrise at the inlet',768,768,moonBay);
  const panel=new THREE.Mesh(new THREE.CircleGeometry(.55,72),new THREE.MeshStandardMaterial({
    map:painting,emissiveMap:painting,emissive:'#fff1d3',emissiveIntensity:.64,
    metalness:0,roughness:.94,side:THREE.DoubleSide
  }));
  panel.name='Moon screen';panel.position.set(0,y,z);bed.add(panel);
  for(const [radius,thickness,color] of [[.555,.035,wood],[.522,.0075,gold]]){
    const hoop=new THREE.Mesh(new THREE.TorusGeometry(radius,thickness,9,72),k.mat(color));
    hoop.position.set(0,y,z);bed.add(hoop);
  }
}

function waves(c,w,h,period,color,dy=0){
  c.save();c.translate(0,dy);c.scale(1,.82);
  c.lineWidth=period/37;c.strokeStyle=color;
  for(let j=-1;j<=h*4/period;j++)for(let i=-1;i<=w/period+1;i++){
    const x=i*period+(j%2)*period*.5,y=j*period*.35;
    for(const t of [.55,.45,.35,.25,.15]){
      c.beginPath();c.arc(x,y,t*period,-2.55,-.59);c.stroke();
    }
  }
  c.restore();
}
function blossom(c,x,y,r,shade){
  c.save();c.translate(x,y);c.rotate(x*.171);
  for(let j=0;j<5;j++){
    c.rotate(Math.PI*.4);
    disc(c,r*.53,0,r*.456,shade);
    ink(c,'#b75538',r*.041,0,0,r*.42,0);disc(c,r*.42,0,r*.072,'#cf7b35');
  }
  disc(c,0,0,r*.157,'#9d442e');c.restore();
}
export function apricotQuilt(c,w,h){
  const grad=c.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,'#edab77');grad.addColorStop(.6,'#d1825c');grad.addColorStop(1,'#ba6144');
  c.fillStyle=grad;c.fillRect(0,0,w,h);
  waves(c,w,h,53,'rgba(255,233,180,.28)');
  const rng=randomStream(19);
  // Dyed plum sprays laid diagonally across the foot of the futon.
  c.save();c.scale(w/720,h/720);
  for(const [x,y,flip,size] of [[-12,532,1,1],[727,441,-1,.77]]){
    c.save();c.translate(x,y);c.scale(flip*size,size);c.rotate(-.25);
    for(const [a,b,d,e,th] of [[0,0,142,-124,14],[140,-122,287,-132,9],[287,-132,364,-212,4],
      [143,-122,145,-278,7],[145,-275,116,-323,4],[206,-126,245,-194,3],[58,-50,188,-36,5],[31,-24,52,-176,7]]){
      const cx=(a+d)/2+8,cy=(b+e)/2-5;
      ink(c,'#77372e',th,a,b,cx,cy,d,e);
      ink(c,'#dba162',th*.22,a,b-3,cx,cy-4,d,e-3);
      for(let n=0;n<3;n++){
        const t=.4+rng()*.66;
        const px=a+(d-a)*t+rng()*40-20,py=b+(e-b)*t+rng()*54-27;
        const col=['#fff2d6','#fdcd97','#ffead5','#ab3425'][Math.floor(rng()*4)];
        if(n===0)disc(c,px,py,7,col);else blossom(c,px,py,n===2?22:14,col);
      }
    }
    c.restore();
  }
  for(let i=0;i<18;i++){
    const x=rng()*720,y=60+rng()*429;
    if(i%4===0)blossom(c,x,y,11,'#ffeccb');
    else {c.fillStyle='#ffddb4';c.beginPath();c.ellipse(x,y,7,3,x,0,Math.PI*2);c.fill();}
  }
  c.restore();
  c.fillStyle='#71352d';c.fillRect(0,h*.80,w,h*.20);
  for(const f of [.778,.79,.82,.926,.94]){c.fillStyle='#ffd18b';c.fillRect(0,f*h,w,f===.82?6:3);}
  for(let x=0;x<w+30;x+=60){
    blossom(c,x,h*.876,16,'#f6c782');
    disc(c,x+30,h*.876,3.5,'#f5d79d');
  }
  pigment(c,w,h);
}

export function oatmeal(c,w,h){
  c.save();c.scale(w/760,h/480);
  c.fillStyle='#c6ac83';c.fillRect(0,0,760,480);
  for(let i=0;i<760;i+=6){
    c.fillStyle=i%4?'#d3b690':'#b99b70';c.fillRect(i,0,2.2,480);
  }
  for(const x of [0,658]){
    c.fillStyle='#364c55';c.fillRect(x,0,102,480);
    for(const dx of [6,12,30,71,90,96]){
      c.fillStyle=dx===30||dx===71?'#dd8c54':'#f5d59e';c.fillRect(x+dx,0,2,480);
    }
    for(let i=0;i<480;i+=32){
      c.save();c.translate(x+51,i+16);c.rotate(Math.PI/4);
      c.fillStyle='#dbad78';c.fillRect(-10,-10,20,20);c.fillStyle='#963f2d';c.fillRect(-6,-6,12,12);c.restore();
    }
  }
  for(let i=0;i<480;i+=3){
    c.fillStyle=i%2?'rgba(255,244,216,.25)':'rgba(82,68,59,.16)';c.fillRect(0,i,760,1);
  }
  c.restore();pigment(c,w,h);
}

export function brocade(c,w,h,red){
  c.fillStyle=red?'#b74d31':'#214252';c.fillRect(0,0,w,h);
  if(red){
    for(let i=-1;i<6;i++)for(let j=0;j<6;j++){
      const x=i*64+(j%2)*32,y=j*57;
      blossom(c,x,y,17,'#f5d69e');disc(c,x+30,y,5,'#de9655');
    }
  }else waves(c,w,h,88,'#a0a588');
  pigment(c,w,h,92);
}
export function pillow(parent,map,width,height,loft,x,y,z){
  const rows=12,cols=16,positions=[],uv=[],indices=[];
  // The panels meet at their stitched edges. Small gathers at the seam and
  // two pinched corners give the cushions a softer silhouette than a box.
  for(const face of [1,-1])for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows,a=u*2-1,b=v*2-1;
    const edge=(1-a*a)*(1-b*b),thickness=Math.pow(Math.max(0,edge),.35);
    const wrinkle=.049*Math.sin(16*a+3*b)*b*b+.034*Math.sin(b*14)*a*a;
    const index=positions.length/3,n=index+cols+1;
    positions.push(a*width*(.46+.038*b*b),b*height*(.466+.032*a*a),loft*(face*thickness+wrinkle));
    uv.push(u,v);
    if(j<rows&&i<cols)indices.push(...(face>0?[index,index+1,n,index+1,n+1,n]:[index,n,index+1,index+1,n,n+1]));
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  const cushion=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map,roughness:1}));
  cushion.position.set(x,y,z);parent.add(cushion);return cushion;
}

export function akari(k,g,x,y,z,r,height){
  const points=[],side='#5a3628';
  for(let i=0;i<=22;i++){
    const a=(i/22-.5)*2.50;
    points.push(new THREE.Vector2(r*Math.cos(a),Math.sin(a)*height*.52));
  }
  const luminous=canvasPrint('Akari silk',96,192,(c,w,h)=>{
    const gradient=c.createLinearGradient(0,0,0,h);
    for(const [stop,color] of [[0,'#d77332'],[.2,'#ffb85e'],[.47,'#ffefbd'],[.68,'#ffe7a3'],[1,'#ce682c']])gradient.addColorStop(stop,color);
    c.fillStyle=gradient;c.fillRect(0,0,w,h);pigment(c,w,h);
  });
  const shade=new THREE.Mesh(new THREE.LatheGeometry(points,24),new THREE.MeshStandardMaterial({
    map:luminous,emissiveMap:luminous,emissive:'#ffdc9f',emissiveIntensity:1.65,roughness:1
  }));
  shade.position.set(x,y,z);g.add(shade);
  for(let i=1;i<22;i+=2){
    const {x:width,y:offset}=points[i];
    k.cyl(g,x,y+offset,z,width+.0015,width+.0015,.006,'#ac6630',{segments:24});
  }
  for(const sign of [-1,1])k.cyl(g,x,y+sign*height*.5,z,.35*r,.35*r,.023,side,{segments:18});
  k.glow(g,x,y,z,'#ffb04f',r*10,.62);
}

// The bedside alcove remains part of the wall, independent of the headboard.
export function cedarAlcove(k,wall){
  k.box(wall,1.232,1.63,.06,2.28,2.37,.019,'#673c2e');
  for(let i=0;i<31;i++)k.box(wall,.129+i*.073,1.639,.083,.049,2.313,.031,
    ['#975632','#a46a3c','#a65d39','#ad7147'][i%4]);
  for(const x of [.11,2.358])k.box(wall,x,1.684,.133,.065,2.49,.159,'#6b4030');
  k.box(wall,1.233,2.68,.135,2.25,.117,.169,'#633726');
  k.box(wall,1.233,2.613,.164,2.14,.016,.059,'#fff0bd',{emissive:'#ffbd60',intensity:1.7});
  k.box(wall,1.233,.558,.116,2.24,.28,.084,'#70442d');
}

// Branches behind rice paper, deliberately soft at the edges.
export function ricePaper(){
  const map=canvasPrint('Lamplit bamboo on washi',384,512,(c,w,h)=>{
    const tint=c.createRadialGradient(137,179,28,172,259,331);
    tint.addColorStop(0,'#ffefd2');tint.addColorStop(.66,'#f7cf95');tint.addColorStop(1,'#d18b5a');
    c.fillStyle=tint;c.fillRect(0,0,w,h);
    const rng=randomStream(16);
    c.save();c.globalAlpha=.35;
    for(const [x,w,dx] of [[42,12,-54],[117,8,-59],[183,7,53],[321,10,110]]){
      ink(c,'#8e593b',w,x,521,x+dx,-18);
      for(let j=0;j<4;j++){
        const y=46+j*144+rng()*34,b=x+dx*(1-y/512),d=rng()>.5?1:-1;
        ink(c,'#8e593b',w*.48,b-w*.68,y,b+w*.68,y-2);
        ink(c,'#8e593b',2.5,b,y,b+d*54,y-45,b+d*96,y-66);
        for(let i=0;i<6;i++){
          c.save();c.translate(b+d*(42+i*9),y-i*6-36);c.rotate((rng()-.25)*2.6*d);
          c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(46*d,-11,73*d,16);
          c.quadraticCurveTo(37*d,17,0,0);c.fillStyle='#99603b';c.fill();c.restore();
        }
      }
    }
    c.restore();pigment(c,w,h);
  });
  return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:'#ffdfa5',emissiveIntensity:.63,
    roughness:1,side:THREE.DoubleSide});
}

export function wallTrim(k,g,length,outer,openings,name){
  const ends=[0,...openings.flatMap(o=>[o.a,o.b]),length];
  const wet=name.startsWith('bath');
  const wood=wet?'#b78355':'#71432c',edge=wet?'#cc9762':'#9e633d';
  // One continuous crown, real return faces on the door jambs and a waist
  // of tongue and groove boards. Nothing spans an opening, even at floor level.
  if(!outer){
    k.box(g,length/2,2.96,0,length,.146,.158,'#63392d');
    k.box(g,length/2,2.865,0,length,.044,.14,edge);
  }
  if(wet&&outer)k.box(g,length/2,2.94,-.084,length,.136,.121,wood);
  for(const s of outer?[-1]:[-1,1]){
    const z=s*(outer?.074:.061);
    for(const x of [.045,length-.045])k.box(g,x,1.647,z,.076,2.479,.058,wood);
    for(const {a,b,head,sill} of openings){
      for(const x of [a,b])k.box(g,x,(head+sill)/2,z,.063,head-sill+.065,.059,edge);
      k.box(g,(a+b)/2,head+.019,z,b-a+.111,.069,.066,wood);
    }
    for(let j=0;j<ends.length-1;j++){
      const a=ends[j],b=ends[j+1],w=b-a;
      const limit=j%2===0?(wet?1.45:1.111):Math.min(1.111,openings[(j-1)/2].sill-.034);
      if(limit<.59||w<.05)continue;
      const top=limit-.033;
      k.box(g,(a+b)/2,(top+.42)/2,z,w,top-.42,.026,wood);
      const count=Math.ceil(w/.139),step=w/count;
      for(let i=0;i<count;i++){
        k.box(g,a+(i+.5)*step,(top+.43)/2,z+s*.016,step-.009,top-.43,.015,
          (wet?['#c79e72','#d4ad7d','#cd9869']:['#9b6041','#ac754a','#a56844'])[i%3]);
      }
      k.box(g,(a+b)/2,top,z+s*.018,w,.055,.057,edge);
      k.box(g,(a+b)/2,.463,z+s*.017,w,.082,.044,wood);
    }
  }
}

// Gold-leaf screen on the dining side of the media cabinet.
export function autumnReeds(c,w,h){
  const rng=randomStream(114);
  const sky=c.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,'#cc975b');sky.addColorStop(.60,'#efd49c');sky.addColorStop(1,'#deaa69');
  c.fillStyle=sky;c.fillRect(0,0,w,h);
  c.save();c.scale(w/840,h/420);
  disc(c,594,126,65,'#c43e24');
  for(const [phase,base,col] of [[0,193,'#c4975a'],[3.4,237,'#948059'],[1.3,286,'#5a6453'],[4,327,'#384f45']]){
    c.beginPath();c.moveTo(-6,420);
    for(let x=-4;x<852;x+=7)c.lineTo(x,base+Math.cos(.011*x+phase)*31+Math.sin(.025*x+phase)*11+rng()*7);
    c.lineTo(852,420);c.fillStyle=col;c.fill();
    for(let i=0;i<16;i++){
      const x=840*rng(),y=base+10+rng()*38;
      ink(c,'rgba(251,217,149,.50)',6,x,y,x+27+rng()*182,y);
    }
  }
  for(let n=0;n<28;n++){
    const x=44+Math.cos(n*.16)*78+85*rng(),y=128+24*Math.sin(n*.48)+rng()*152;
    c.strokeStyle=n%3?'#364642':'#584c36';c.lineWidth=3;
    c.beginPath();c.moveTo(x-94,430);c.quadraticCurveTo(x-96,y+34,x,y);c.stroke();
    for(let i=0;i<20;i++){
      const dx=x+i*3,dy=y-i*1.05;
      ink(c,'#5b5036',2,dx,dy,dx+7,dy+(i%2?-13:8)*Math.sin(i*.14));
    }
  }
  for(let i=0;i<8;i++){
    const x=244+i*32,y=85+Math.sin(i*.45)*54;
    ink(c,'#4e4936',2.8,x-13,y-5,x-3,y,x,y+5,x+6,y,x+13,y-3);
  }
  c.fillStyle='#ba4126';c.fillRect(756,221,29,35);c.strokeStyle='#efd8ac';c.lineWidth=2;c.strokeRect(761,226,19,25);
  c.restore();pigment(c,w,h);
}

// Hand-dyed split curtain on the genkan side, with a reserved five-petal mon.
export function indigoNoren(){
  const dye=canvasPrint('Indigo crest',288,320,(c,w,h)=>{
    c.fillStyle='#26495b';c.fillRect(0,0,w,h);
    for(const y of [19,279,292])ink(c,'#c5c29b',3,0,y,w,y);
    c.lineWidth=6;c.strokeStyle='#f1deb1';c.beginPath();c.arc(144,148,82,0,Math.PI*2);c.stroke();
    blossom(c,144,148,70,'#ffebc1');
    for(let i=0;i<w;i+=3)ink(c,'rgba(12,38,53,.16)',1,i,0,i,h);
    pigment(c,w,h);
  });
  return new THREE.MeshStandardMaterial({map:dye,side:THREE.DoubleSide,roughness:1});
}

// Furin at the edge of the street bay. Its paper strip hangs clear of the
// light and of the open view between the two leaves of the blind.
export function summerBell(k,g,x,z){
  k.cyl(g,x,2.417,z,.004,.004,.439,'#844534',{segments:5});
  k.cyl(g,x,2.211,z,.058,.084,.082,'#577779',{segments:12});
  k.cyl(g,x,2.259,z,.017,.062,.033,'#6b9491',{segments:12});
  k.cyl(g,x,2.172,z,.084,.084,.012,'#d6a659',{segments:12});
  k.cyl(g,x,2.122,z,.005,.005,.150,'#9c5738',{segments:5});
  k.box(g,x,1.962,z,.052,.187,.006,'#efe2bc');
  for(const s of [-1,1])for(let i=0;i<3;i++)
    k.box(g,x,1.919+i*.03,z+s*.004,.032-i*.005,.012,.002,i===1?'#517a7e':'#d66745');
}

export function pendantCluster(k,wall,x){
  const z=-.380;
  k.box(wall,x,2.714,-.235,.072,.063,.378,'#714531');
  k.box(wall,x,2.666,-.120,.088,.179,.088,'#6f432f');
  k.box(wall,x,2.693,z,.493,.042,.061,'#724628');
  for(const [dx,y,r] of [[-.18,2.197,.103],[.102,2.012,.158]]){
    k.cyl(wall,x+dx,(2.693+y)*.5,z,.006,.006,2.693-y,'#49312a',{segments:6});
    akari(k,wall,x+dx,y,z,r,r*1.96);
  }
}
