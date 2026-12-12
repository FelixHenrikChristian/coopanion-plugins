import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Each roof owns its snow and lights. Changing a wall mode, walking through
// a doorway, and assembling the model therefore all use the same visibility.
export function buildSeasonalStreet(k,scene,home,shop,tea){
  const {THREE,group,mat,box,cyl,line,glow}=k;
  const street=group('街の四季',3.34);
  const layers=[];
  function layer(parent,name){
    const g=new THREE.Group();g.userData.preserveBatch=true;g.name=name;
    parent.add(g);layers.push(g);return g;
  }
  const snow='#e1ecfb',powder='#f7fcff',shade='#c9dcef',fir='#215846';
  const poly=new THREE.IcosahedronGeometry(1),ball=new THREE.IcosahedronGeometry(1,1);
  let seed=4742;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function mesh(parent,geometry,x,y,z,color,scales=[1,1,1],opts={}){
    const m=new THREE.Mesh(geometry,mat(color,opts));
    m.position.set(x,y,z);m.scale.set(...scales);m.castShadow=m.receiveShadow=true;
    parent.add(m);return m;
  }
  function mound(parent,x,y,z,w,h,d,color=snow){
    const m=mesh(parent,ball,x,y,z,color,[w,h,d]);
    m.rotation.y=random()*.28-.14;return m;
  }
  function slab(parent,x,y,z,w,h,d,tilt=0){
    const geo=new RoundedBoxGeometry(w,h,d,1,Math.min(.104,h*.46));
    const m=mesh(parent,geo,x,y,z,snow);m.rotation.z=tilt;
  }
  function ridge(g,x,y,z,length,vertical=false,r=.15){
    const n=Math.max(1,Math.ceil(length/.48)),size=length/n;
    for(let i=0;i<n;i++){
      const off=(i+.5)*size-length/2,half=size*(.57+random()*.31);
      mound(g,x+(vertical?0:off),y,z+(vertical?off:0),vertical?r:half,r*(.61+random()*.54),vertical?half:r,i%4?powder:snow);
    }
  }
  function roof(g,x,y,z,w,d,h=.22){
    slab(g,x,y+h*.36,z,w+.05,h,d+.05);
    for(const sign of [-1,1]){
      ridge(g,x,y+h*.72,z+(d/2-.057)*sign,w-.14,false,.102);
      ridge(g,x+(w/2-.046)*sign,y+h*.70,z,d-.18,true,.098);
    }
  }
  const citySnow=layer(street,'snow');
  roof(citySnow,9.37,5.37,-.798,4.62,4.33);
  roof(citySnow,14.78,3.29,-.9765,4.78,4.15);
  roof(citySnow,11.37,7.44,-7.16,7.58,5.29);
  slab(citySnow,9.42,8.40,-8.21,1.77,.192,1.48);
  slab(citySnow,15.27,2.73,11.73,3.47,.18,7.04,.095);
  ridge(citySnow,13.58,2.62,11.73,7,true,.105);
  for(const [x,y,z,w,d,a] of [[9.37,2.61,1.584,4.53,.91,.211],[14.78,2.57,1.40,4.81,.72,.368]]){
    const awning=new THREE.Group();awning.position.set(x,y,z);awning.rotation.x=a;citySnow.add(awning);
    slab(awning,0,0,0,w,.155,d);ridge(awning,0,.041,d/2-.04,w-.09,false,.079);
  }
  const shopSnow=layer(shop.roof[1],'snow');
  roof(shopSnow,-1.295,3.81,-1.9015,7.705,5.954,.235);
  const teaSnow=layer(tea.roof[1],'snow');
  for(const s of [-1,1]){
    slab(teaSnow,-8.386+s*1.059,3.48,-1.6825,2.57,.243,5.51,-s*Math.atan2(1.24,2.068));
    ridge(teaSnow,-8.386+s*2.106,2.85,-1.6825,5.40,true,.116);
  }
  ridge(teaSnow,-8.386,4.185,-1.6825,5.54,true,.20);
  const [deck,clerestory,plant,terrace]=home.roof;
  const deckSnow=layer(deck,'snow');
  // A cleared cedar sitting area beside the snow bank on the terrace.
  slab(deckSnow,-3,3.342,10.48,12.31,.25,4.82);
  slab(deckSnow,-.155,3.339,14.51,6.66,.24,3.49);
  for(const z of [8.135,16.30])ridge(deckSnow,-3,3.49,z,12.32,false,.128);
  for(const x of [-9.155,3.155])ridge(deckSnow,x,3.49,12.217,8.16,true,.128);
  const high=layer(clerestory,'snow');
  roof(high,-2.30,3.934,10.91,7.04,3.998,.195);
  for(const x of [-3.64,-1.35]){
    const skyLight=new THREE.Group();skyLight.position.set(x,4.208,10.965);skyLight.rotation.x=-.112;high.add(skyLight);
    slab(skyLight,0,0,0,1.577,.119,1.39);
  }
  slab(layer(plant,'snow'),1.78,4.378,10.467,2.05,.19,2.49);
  const teaDeck=layer(terrace,'snow');
  slab(teaDeck,-6.96,5.014,13.923,3.49,.17,1.793);
  ridge(teaDeck,-5.36,3.935,15.689,2.38,false,.174);
  for(const z of [15.164,15.58])ridge(teaDeck,-6.96,4.994,z,3.50,false,.073);

  // Keep entrances, crossing markings, crop beds and the paths to them clear.
  const fenceRuns=[[-10.81,-.04],[1.94,8.08],[9.27,12.92],[14.72,17.74]];
  for(const [a,b] of fenceRuns){
    ridge(citySnow,(a+b)/2,1.073,7.64,b-a,false,.067);
    ridge(citySnow,(a+b)/2,.177,7.41,b-a-.19,false,.19);
  }
  for(const x of [-10.81,12.92,17.74])ridge(citySnow,x,1.069,12.896,10.51,true,.062);
  ridge(citySnow,3.465,1.07,18.15,28.55,false,.067);
  for(const [a,b,z] of [[-11.21,-3.6,6.30],[3.09,7.63,6.30],[9.7,13.14,6.30],[14.9,17.83,6.30],
    [-10.58,-6.37,2.44],[-5.89,-3.64,2.44],[7.3,10.91,2.44],[11.94,14.32,2.44],[15.6,17.89,2.44]]){
    ridge(citySnow,(a+b)/2,.155,z,b-a,false,.18);
  }
  // Unwalked lanes collect snow right up to the edges of the block.
  for(const [x,z,w,d] of [[16.688,-6.981,2.784,7.77],[10.83,-10.406,14.26,1.15],
    [-3.86,-10.474,14.884,.977],[-10.883,-2.86,.67,11.97],[-11.12,12.47,.546,11.725],
    [17.64,-.192,.733,5.35],[3.38,18.35,29.2,.282]]){
    slab(citySnow,x,.21,z,w,.131,d);
  }

  // Trees are still the original instanced crowns. Cap the actual branches
  // and colour the existing instances, so no extra forest is drawn underneath.
  const foliage=[];
  for(const name of ['Street crowns','Garden crowns']){
    const crowns=scene.getObjectByName(name);
    const caps=new THREE.InstancedMesh(ball,mat(powder),crowns.count);
    const pose=new THREE.Object3D(),m=new THREE.Matrix4();
    for(let i=0;i<crowns.count;i++){
      crowns.getMatrixAt(i,m);m.decompose(pose.position,pose.quaternion,pose.scale);
      pose.position.y+=pose.scale.y*.75;pose.scale.multiply(new THREE.Vector3(.935,.47,.94));
      pose.updateMatrix();caps.setMatrixAt(i,pose.matrix);
    }
    caps.receiveShadow=true;caps.computeBoundingSphere();layer(crowns.parent,'snow').add(caps);
    foliage.push(crowns);
  }
  const leaves={
    spring:['#ee9ba9','#ffcec2','#e8899b','#ffc1c7','#f6b1ae'],
    summer:['#448364','#508b63','#4d855c','#80a967','#488e76'],
    autumn:['#d34a31','#f49640','#b73c24','#e37628','#fed076'],
    winter:['#316350','#2b524d','#446860','#466254','#295449']
  };
  for(const season of ['spring','autumn','summer']){
    const g=layer(street,season);
    for(const [x,z] of [[-9.87,8.42],[16.10,8.38],[-8.68,-5.71],[-1.86,-7.31]]){
      if(season==='summer'){
        for(let i=0;i<7;i++){
          const angle=i*2.40,X=x+.34*Math.sin(angle),Z=z+.27*Math.cos(angle);
          const base=z>0?.27:.22;
          mound(g,X,base+.09,Z,.144,.185,.136,'#65966a');
          for(let j=0;j<5;j++)mesh(g,poly,X+.06*Math.sin(j*2),base+.247+.024*j,Z+.06*Math.cos(j*2),
            ['#9293d6','#afc5ff','#bd97df'][i%3],[.084,.084,.084]);
        }
      }else{
        for(let i=0;i<42;i++){
          const angle=i*2.4,r=.32+random()*.94;
          const px=x+r*Math.cos(angle),pz=z+r*Math.sin(angle);
          const m=mesh(g,poly,px,.169,pz,leaves[season][i%5],[.044,.006,.024]);
          m.rotation.y=angle;m.castShadow=false;
        }
      }
    }
  }

  // All the small bulbs on one fixture share one draw call. A soft additive
  // fringe follows the lens size without a full-screen bloom pass or extra lights.
  const bulbs=new Map();
  const lights=['#ffaf45','#ffe6ab','#ff6051','#ffe8b5','#84efdf','#ffd66b'];
  function bulb(g,x,y,z,size=.28,color=lights[0]){
    if(!bulbs.has(g))bulbs.set(g,[]);
    bulbs.get(g).push({x,y,z,size,color});
  }
  function strand(g,a,b,sag=.18,spacing=.209,loops=1){
    const n=Math.max(3,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/spacing));
    const cable=[];
    for(let i=0;i<=n;i++){
      const t=i/n,[x,y,z]=a.map((v,j)=>v+(b[j]-v)*t);
      const h=y-Math.abs(Math.sin(t*loops*Math.PI))*sag;
      cable.push([x,h,z]);
      if(i){
        cyl(g,x,h-.031,z,.012,.017,.061,'#534637',{segments:5});
        bulb(g,x,h-.079,z,.308,lights[i%lights.length]);
      }
    }
    line(g,cable,'#3d4647',.009);
  }
  function star(g,x,y,z,r,ry){
    const shape=new THREE.Shape();
    for(let i=0;i<10;i++){
      const angle=Math.PI*i/5,rr=i%2?r*.469:r;
      shape[i?'lineTo':'moveTo'](Math.sin(angle)*rr,Math.cos(angle)*rr);
    }
    shape.closePath();
    const geometry=new THREE.ExtrudeGeometry(shape,{depth:.041,bevelSize:.019,bevelThickness:.022,bevelSegments:1});
    mesh(g,geometry,x,y,z,'#ffe99e',[1,1,1],{emissive:'#ffac30',intensity:2.1}).rotation.y=ry;
    glow(g,x,y,z+.04,'#ffac48',r*5.7,.64);
  }
  function gift(g,x,y,z,w,h,d,colour){
    box(g,x,y+h/2,z,w,h,d,colour);box(g,x,y+h-.026,z,w+.021,.064,d+.021,colour);
    box(g,x,y+h*.51,z,.066,h+.028,d+.031,'#ffe1a0');
    box(g,x,y+h*.51,z,w+.031,h+.031,.063,'#ffe1a0');
    for(const s of [-1,1])mound(g,x+s*.047,y+h+.038,z,.067,.03,.039,'#eda249').rotation.z=s*.52;
  }
  // Two continuous rings per branch and uneven, drooping skirt tips give
  // each storey its own silhouette. The snow leaves the green fringe visible.
  function branches(g,y,r,h,phase){
    const side=42,angle=i=>i*Math.PI*2/side+phase;
    function ring(u,v,jag){
      return Array.from({length:side},(_,i)=>{
        const a=angle(i),w=1+(i%3===0?.086:-.07)*jag+.044*Math.sin(9*a);
        return [Math.cos(a)*r*u*w,y+h*v+jag*.049*Math.sin(a*14+.17),Math.sin(a)*r*u*w];
      });
    }
    function band(top,bottom,color){
      const pos=[];
      for(let i=0;i<side;i++){
        const j=(i+1)%side;pos.push(...top[i],...bottom[j],...bottom[i],...top[i],...top[j],...bottom[j]);
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();
      mesh(g,geo,0,0,0,color);
    }
    const lip=ring(1,0,1),base=ring(.78,-.058,.4),snowLip=ring(.91,.156,.85);
    band(ring(.02,1,0),lip,'#317858');band(lip,base,fir);band(base,ring(0,.22,0),'#1b463c');
    band(ring(0,1.105,0),snowLip,powder);band(snowLip,ring(.739,.115,.70),shade);
    for(let i=0;i<side;i+=3){
      const a=angle(i);
      if(i%9===0)mound(g,...snowLip[i],r*.15,.06,r*.14,powder);
      if(i%6&&r<.62||i%15===0)continue;
      const [ox,oy,oz]=lip[i],drop=.041+random()*.09;
      const color=['#fd5039','#ffbd3c','#51c6cd','#d32739','#fcc365'][i%5];
      const size=(.041+random()*.031)*Math.min(1,r+.36);
      mesh(g,ball,ox,oy-drop,oz,color,[size,size*1.06,size],{roughness:.32,metalness:.46,emissive:'#bd7237',intensity:.16});
      cyl(g,ox,oy-drop*.5+.024,oz,.011,.015,drop,'#fbcd78',{segments:6});
    }
    for(let i=0;i<side;i+=2){
      const a=angle(i+.4);
      bulb(g,Math.cos(a)*r*1.042,y+.046+Math.sin(a*4)*.065,Math.sin(a)*r*1.042,.356,lights[(i/2)%lights.length]);
    }
  }
  function firTree(parent,x,y,z,scale){
    const g=new THREE.Group();parent.add(g);g.position.set(x,y,z);g.scale.setScalar(scale);
    cyl(g,0,.277,0,.148,.19,.55,'#764c36',{segments:10});
    cyl(g,0,.095,0,.38,.47,.19,'#8f4133',{segments:12});
    cyl(g,0,.202,0,.419,.431,.067,'#d08a4a',{segments:12});
    const levels=[[.59,1.03,.93],[1.12,.91,.90],[1.63,.722,.87],[2.08,.536,.8],[2.482,.36,.75]];
    levels.forEach(([h,r,d],i)=>branches(g,h,r,d,i*.81));
    cyl(g,0,3.25,0,.017,.023,.214,'#c0904d',{segments:6});
    star(g,0,3.41,0,.263,.75);
    gift(g,.624,0,.353,.37,.325,.334,'#b32a26');
    gift(g,.019,0,.72,.512,.23,.401,'#238479');
    gift(g,-.505,0,.563,.296,.33,.293,'#bc6944');
    gift(g,.721,0,-.253,.321,.274,.422,'#862842');
    glow(g,.07,.41,.59,'#ff9838',1.93,.19);
  }
  const christmas=layer(street,'christmas');
  const roofChristmas=layer(terrace,'christmas');
  firTree(roofChristmas,-1.92,3.437,14.683,1.098);
  firTree(christmas,16.68,.269,-5.259,1.12);
  for(const z of [13.017,15.642])strand(roofChristmas,[-8.61,4.89,z],[-5.31,4.89,z],.265,.202,2);
  const houseString=layer(deck,'christmas');
  for(const z of [8.012,16.433])strand(houseString,[-9.18,3.333,z],[3.183,3.333,z],.266,.203,5);
  strand(houseString,[3.292,3.325,8.1],[3.292,3.325,16.35],.245,.223,4);
  const storeString=layer(shop.roof[1],'christmas');
  strand(storeString,[-5.13,3.829,1.179],[2.575,3.829,1.179],.209,.189,4);
  strand(storeString,[2.678,3.829,1.05],[2.678,3.829,-4.83],.207,.183,3);
  const teaString=layer(tea.roof[1],'christmas');
  for(const sign of [-1,1])strand(teaString,[-8.386,3.89,1.159],[-8.386+sign*2.096,2.634,1.159],.118,.183,1);
  for(const [a,b] of fenceRuns)strand(christmas,[a,1.07,7.557],[b,1.07,7.557],.204,.204,Math.max(1,Math.round((b-a)/2.14)));
  strand(christmas,[7.14,2.39,2.074],[11.60,2.39,2.074],.079,.196,4);
  strand(christmas,[12.46,2.32,1.807],[17.11,2.32,1.807],.078,.19,4);
  strand(christmas,[7.72,5.72,-4.422],[14.19,5.72,-4.422],.168,.22,3);

  function snowman(g,x,y,z,turn){
    const body=new THREE.Group();body.position.set(x,y,z);body.rotation.y=turn;g.add(body);
    mound(body,0,.305,0,.353,.359,.349,powder);mound(body,0,.78,0,.263,.269,.265,powder);
    for(const s of [-1,1]){
      mound(body,.089*s,.832,.243,.024,.031,.024,'#2f3543');
      line(body,[[.238*s,.36,0],[.493*s,.53,-.081],[.585*s,.664,-.078]],'#795034',.021);
      line(body,[[.493*s,.53,-.081],[.611*s,.56,-.122]],'#795034',.018);
    }
    for(const y of [.436,.286,.157])mound(body,0,y,.34,.028,.028,.026,'#3a3640');
    cyl(body,0,.781,.32,.006,.041,.175,'#ff8635',{segments:8}).rotation.x=Math.PI/2;
    cyl(body,0,.58,0,.24,.26,.104,'#d63836');
    box(body,.116,.436,.315,.105,.286,.052,'#da4338').rotation.z=.182;
    cyl(body,0,.965,0,.244,.282,.089,'#b73333');cyl(body,0,1.112,0,.081,.24,.253,'#d53430');
    mound(body,0,1.234,0,.087,.087,.087,powder);
  }
  snowman(christmas,-9.992,.16,7.01,2.16);
  snowman(christmas,17.29,.16,1.733,-.54);
  function wreath(g,x,y,z,s){
    for(let i=0;i<28;i++){
      const a=i*Math.PI/14,ox=x+.30*s*Math.cos(a),oy=y+.30*s*Math.sin(a);
      const leaf=mesh(g,poly,ox,oy,z,i%3?'#287057':'#438761',[.139*s,.081*s,.069*s]);
      leaf.rotation.z=a+Math.PI*.27;
      if(i%2===1)bulb(g,ox,oy,z+.074*s,.18*s,i%4===1?'#ff492c':'#ffd265');
    }
    for(const d of [-1,1]){
      mound(g,x+d*s*.081,y-.234*s,z+.067*s,.102*s,.059*s,.053*s,'#ef3633').rotation.z=d*.34;
      box(g,x+d*s*.068,y-.36*s,z+.071*s,.063*s,.207*s,.023*s,'#b32c2e').rotation.z=d*.369;
    }
  }
  wreath(storeString,-3.184,2.413,1.144,.77);
  wreath(christmas,11.083,1.86,1.493,.79);
  // The light cord and the door wreath belong to their walls. The tiny
  // tokonoma display, on the other hand, stays with the birch reading bench.
  const bay=layer(home.streetLiving,'christmas');
  strand(bay,[.332,2.665,-.208],[3.713,2.665,-.208],.169,.168,3);
  for(const [x,drop] of [[.912,.48],[2.049,.35],[3.183,.50]]){
    const h=2.505-drop;
    line(bay,[[x,2.502,-.205],[x,h,-.205]],'#c79758',.005);
    const pendant=new THREE.Group();bay.add(pendant);
    pendant.position.set(x,h,-.205);pendant.scale.setScalar(.298);
    star(pendant,0,0,0,.252,Math.PI);
  }
  wreath(layer(home.entry,'christmas'),.99,2.01,.146,.69);

  const seat=scene.getObjectByName('Birch window seat');
  function display(name){
    const g=layer(seat,name);g.position.set(.521,.389,.014);
    box(g,0,.008,0,.219,.016,.24,'#813524');
    box(g,0,.019,0,.202,.007,.216,'#d69a52');
    return g;
  }
  const tabletop=display('christmas');
  cyl(tabletop,0,.081,0,.080,.062,.119,'#983423',{segments:10});
  cyl(tabletop,0,.113,0,.086,.086,.017,'#e8bc71',{segments:10});
  for(let j=0;j<4;j++){
    const r=.139-.020*j, y=.145+.09*j;
    const tier=cyl(tabletop,0,y+.083,0,.012,r,.181,j%2?'#2a735b':'#1e5c47',{segments:10});
    tier.rotation.y=j*.942;
    for(let i=0;i<7;i++){
      const t=i*Math.PI*2/7+j;
      const x=r*.945*Math.cos(t),z=r*.945*Math.sin(t);
      if(i%2)bulb(tabletop,x,y+.016,z,.139,i===3?'#ffc047':'#ffe4a2');
      else mound(tabletop,x,y+.013,z,.017,.020,.017,i%4?'#ef4432':'#e6b450');
    }
  }
  const topper=new THREE.Group();tabletop.add(topper);
  topper.position.y=.601;topper.scale.setScalar(.19);star(topper,0,0,0,.274,-.35);
  const mochi=display('newyear');
  box(mochi,0,.061,0,.146,.075,.146,'#c99668');
  box(mochi,0,.105,0,.202,.019,.202,'#e6bd84');
  box(mochi,0,.118,0,.166,.009,.166,powder).rotation.y=.785;
  for(const sign of [-1,1])mound(mochi,.078*sign,.148,0,.078,.013,.040,'#548159').rotation.z=sign*.33;
  mound(mochi,0,.169,0,.111,.064,.102,'#f4eddd');
  mound(mochi,0,.247,0,.085,.057,.085,'#fff3e1');
  mound(mochi,0,.333,0,.043,.039,.043,'#fa932e');
  mound(mochi,.031,.372,0,.038,.008,.018,'#548159').rotation.z=.29;
  // A single flower arrangement changes through the non-holiday months.
  for(const season of ['spring','summer','autumn']){
    const sprig=display(season);sprig.userData.ordinaryDay=true;
    mound(sprig,0,.106,0,.084,.096,.084,season==='spring'?'#7ca498':season==='summer'?'#d8e1d2':'#99704b');
    cyl(sprig,0,.192,0,.045,.036,.056,'#6a7973',{segments:12});
    for(let i=0;i<3;i++){
      const x=[-.125,.015,.132][i],y=(season==='summer'?.334:.424)+[.016,.117,.040][i],z=[-.011,-.052,.057][i];
      line(sprig,[[0,.207,0],[x*.39,y-.092,z*.4],[x,y,z]],'#5c6948',.006);
      mound(sprig,x*.53,y-.080,z*.62,.051,.011,.022,season==='autumn'?'#c25124':'#608154').rotation.z=i%2?.72:-.63;
      if(season==='summer'){
        for(let j=0;j<9;j++)mesh(sprig,poly,x+.042*Math.cos(2.4*j),y+.009*j,z+.038*Math.sin(2.4*j),
          ['#9190dc','#a5c2ff','#c0a4e8'][j%3],[.036,.037,.038]);
      }else if(season==='spring'){
        for(let j=0;j<5;j++)mound(sprig,x+.031*Math.sin(j*1.257),y+.032*Math.cos(j*1.257),z,.024,.023,.014,'#f6b9c1');
        mound(sprig,x,y,z+.012,.016,.016,.008,'#ffd780');
      }else{
        for(let j=-2;j<=2;j++){
          const a=j*.59;
          mesh(sprig,poly,x+.033*Math.sin(a),y+.033*Math.cos(a),z,i%2?'#e88f32':'#bf4026',[.018,.049,.009]).rotation.z=-a;
        }
      }
    }
  }

  // Kadomatsu in lacquered tubs and paper lanterns for the first week of the year.
  function bamboo(g,x,z){
    cyl(g,x,.359,z,.216,.172,.401,'#814c30',{segments:12});
    for(const y of [.186,.467,.546])cyl(g,x,y,z,.213,.217,.043,y===.467?'#ba3930':'#e2ad58',{segments:12});
    for(const [dx,dz,h] of [[0,0,.738],[.113,.028,.469],[-.083,.085,.573]]){
      cyl(g,x+dx,.55+h/2,z+dz,.057,.059,h,'#7c9e50',{segments:10});
      cyl(g,x+dx,.55+h,z+dz,.055,.055,.035,'#f3db8a',{segments:10}).rotation.x=.46;
      cyl(g,x+dx,.45+h,z+dz,.06,.06,.018,'#456749',{segments:10});
    }
    for(let i=0;i<19;i++){
      const a=i*2.4,ox=x+Math.sin(a)*.16,oz=z+Math.cos(a)*.16;
      const b=mesh(g,poly,ox,.653,oz,i%3?fir:'#558653',[.081,.182,.091]);b.rotation.set(.56*Math.cos(a),0,-.56*Math.sin(a));
      if(i%3===1)mound(g,ox,.731,oz,.049,.046,.049,'#db4136');
    }
  }
  const newYear=layer(street,'newyear');
  for(const [x,z] of [[-9.917,1.20],[-6.65,1.28],[-.358,7.192],[2.92,7.202]])bamboo(newYear,x,z);
  function lanterns(g,x0,x1,z,h,n){
    const path=[];
    for(let i=0;i<=n;i++){
      const x=x0+i*(x1-x0)/n,y=h-.21*Math.abs(Math.sin(i*2*Math.PI/n));path.push([x,y,z]);
      if(i===0||i===n)continue;
      cyl(g,x,y-.238,z,.147,.147,.308,'#ef6445',{segments:12,emissive:'#ff5226',intensity:.68});
      for(const dy of [.083,.39])cyl(g,x,y-dy,z,.127,.128,.043,'#523325',{segments:12});
      cyl(g,x,y-.039,z,.012,.012,.082,'#483833',{segments:5});
      for(let j=0;j<5;j++)cyl(g,x,y-.128-j*.054,z,.152,.152,.007,'#b43520',{segments:12});
      bulb(g,x,y-.218,z+.132,.61,'#ffc06f');
    }
    line(g,path,'#483427',.013);
  }
  lanterns(layer(terrace,'newyear'),-8.61,-5.31,15.664,4.881,6);
  lanterns(layer(shop.roof[1],'newyear'),-5.05,2.5,1.117,2.85,10);
  lanterns(newYear,7.13,11.61,2.097,2.39,7);
  for(const [parent,points] of bulbs){
    const geo=new THREE.BufferGeometry(),color=new THREE.Color();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(b=>[b.x,b.y,b.z]),3));
    geo.setAttribute('hue',new THREE.Float32BufferAttribute(points.flatMap(b=>color.set(b.color).toArray()),3));
    geo.setAttribute('diameter',new THREE.Float32BufferAttribute(points.map(b=>b.size),1));
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{height:{value:800}},
      vertexShader:`
        attribute vec3 hue;attribute float diameter;uniform float height;varying vec3 tint;
        void main(){
          vec4 eye=modelViewMatrix*vec4(position,1.);tint=hue;
          gl_Position=projectionMatrix*eye;
          gl_PointSize=clamp(height*projectionMatrix[1][1]*.5*diameter/max(1.,-eye.z),4.,80.);
        }`,
      fragmentShader:`
        varying vec3 tint;
        void main(){
          float r=length(gl_PointCoord-.5)*2.;
          float bulb=1.-smoothstep(.095,.219,r);
          float halo=exp(-r*4.)*(1.-smoothstep(.78,1.,r));
          gl_FragColor=vec4(tint*(1.+bulb*.9)+vec3(.15)*bulb,min(1.,bulb+halo));
          #include <colorspace_fragment>
        }`
    });
    const pointsMesh=new THREE.Points(geo,material);
    pointsMesh.renderOrder=3;pointsMesh.onBeforeRender=renderer=>{
      material.uniforms.height.value=renderer.getRenderTarget()?.height??renderer.domElement.height;
    };
    parent.add(pointsMesh);
  }
  return function show({season,holiday,weather}){
    const snowy=weather==='snow'||holiday==='christmas';
    for(const layer of layers)layer.visible=layer.name==='snow'?snowy:
      layer.name===holiday||layer.name===season&&(!layer.userData.ordinaryDay||holiday==='none');
    const color=new THREE.Color(),palette=leaves[season],m=new THREE.Matrix4();
    for(const crowns of foliage){
      for(let i=0;i<crowns.count;i++){
        crowns.getMatrixAt(i,m);
        const shade=crowns.name==='Garden crowns'&&m.elements[13]<1?leaves.summer:palette;
        crowns.setColorAt(i,color.set(shade[(i*7+Math.floor(i/12))%shade.length]));
      }
      crowns.instanceColor.needsUpdate=true;
    }
  };
}
