import * as THREE from 'three';

const chestnut='#72402b',sugi='#ac6e3f',hinoki='#dfb16f',bronze='#5b4332';
const indigo='#385369',glaze='#427774',ivory='#eee0bd',madder='#b4422d';
const bulb={emissive:'#ffbc66',intensity:1.54};

// A bent trunk and layered clusters are clearer at miniature scale than many
// individual leaves. All of the twigs and moss are merged with their stand.
function pine(k,parent,x,y,z,scale=1){
  const g=new THREE.Group();parent.add(g);g.position.set(x,y,z);g.scale.setScalar(scale);
  k.box(g,0,.049,0,.408,.078,.255,glaze);
  k.box(g,0,.101,0,.433,.028,.276,'#567d70');
  k.box(g,0,.116,0,.408,.009,.249,'#594136');
  const crown=new THREE.IcosahedronGeometry(1,0);
  function pad(x,y,z,w,h,d,tint){
    const leaf=new THREE.Mesh(crown,k.mat(tint));
    leaf.position.set(x,y,z);leaf.scale.set(w,h,d);leaf.rotation.y=x*24+y;g.add(leaf);
  }
  for(let i=-2;i<=2;i++)pad(i*.074,.119,.036*Math.cos(i),.090,.027+.014*Math.cos(i),.095,'#75803e');
  const path=[[.06,.10,0],[-.037,.208,0],[-.026,.263,0],[.09,.344,.012],[.02,.442,0]];
  for(let i=1;i<path.length;i++)k.rod(g,path[i-1],path[i],.038-.005*i,chestnut);
  for(const [dx,dy,dz,r,branch] of [[-.21,.26,-.02,.13,1],[.211,.353,.014,.105,3],[-.12,.396,.08,.108,3],[.005,.473,0,.123,4]]){
    k.rod(g,path[branch],[dx,dy,dz],.012,bronze);
    pad(dx,dy,dz,r,.048,r*.72,'#254c3c');
    for(let i=0;i<6;i++)pad(dx+r*.56*Math.sin(i),dy+.028+.021*Math.sin(i*4),dz+r*.5*Math.cos(i),
      r*.60,.047,r*.62,i%3?'#446e46':'#739555');
  }
}

function basket(k,g,x,y,z,w,h,d){
  k.soft(g,x,y+h*.5,z,w-.012,h-.009,d-.012,.026,'#965830');
  const n=Math.round(h/.026);
  for(let i=0;i<=n;i++){
    const top=i===n||i===0;
    k.box(g,x,y+h*i/n,z,w,top?.025:.016,d,top?'#845531':i%2?'#cf9857':'#deae6f');
  }
  for(const s of [-1,1]){
    for(let i=0;i<7;i++)k.box(g,x+(i-3)*w/7,y+h*.49,z+d*.499*s,.010,h*.87,.006,'#b77638');
    for(let i=-1;i<=1;i++)k.box(g,x+w*.499*s,y+h*.49,z+i*d*.28,.006,h*.87,.010,'#bc803d');
    k.soft(g,x,y+h*.70,z+d*.505*s,w*.237,.036,.009,.004,'#6a4229');
  }
}

// Freestanding joinery stays with the kitchen equipment in a cutaway. The
// windows and the worktops are still visible between its two tiers.
export function finishKitchen(k,{stove,sink,fridge,prep,pantry}){
  const {box,cyl,rod,soft}=k;
  for(const [g,w,d,base] of [[stove,1.53,.561,1.212],[sink,1.42,.60,1.278]]){
    box(g,0,.125,0,w+.018,.047,d+.008,chestnut);
    box(g,0,.776,0,w+.016,.040,d+.038,sugi);
    for(const s of [-1,1]){
      box(g,s*(w/2-.025),.45,.5*d+.018,.043,.656,.035,'#386366');
      // Full timber finish on the veranda-facing side.
      box(g,s*w*.244,.456,-d*.5-.014,w*.471,.580,.024,'#74412c');
      for(let i=-3;i<=3;i++)box(g,s*w*.244+i*w*.066,.456,-d*.5-.032,w*.061,.550,.019,
        i%2?'#976040':'#ad7144');
      box(g,s*(w/2-.049),(base+.82)/2,-d*.5-.012,.056,base-.8,.045,chestnut);
    }
    box(g,0,(base+.84)/2,-d*.5-.021,w-.169,base-.842,.017,'#586d65');
    for(let i=-5;i<=5;i++)box(g,i*w*.078,(base+.84)/2,-d*.5-.032,.015,base-.843,.012,'#ccac75');
    box(g,0,base,-d*.5,w+.02,.034,.065,sugi);
  }
  for(const x of [-.698,.698]){
    box(stove,x,1.348,-.211,.041,1.028,.061,chestnut);
    rod(stove,[x,1.486,-.218],[x,1.731,.012],.012,bronze);
  }
  box(stove,0,1.761,-.107,1.515,.052,.294,sugi);
  box(stove,0,1.785,.041,1.51,.035,.021,'#945031');
  box(stove,0,1.724,-.082,1.302,.021,.078,'#fff3c1',bulb);
  k.glow(stove,0,1.702,-.05,'#ffc261',1.06,.24);
  for(const [i,tint] of [indigo,ivory,madder,glaze].entries()){
    const x=-.544+i*.228,h=i%2?.167:.224;
    cyl(stove,x,1.789+h/2,-.102,.083,.088,h,tint,{segments:16});
    cyl(stove,x,1.798+h,-.102,.087,.088,.031,chestnut,{segments:16});
    box(stove,x,1.902,-.017,.063,.074,.009,'#ffe6af');
    for(const y of [1.878,1.901,1.922])box(stove,x,y,-.011,.025,.006,.004,bronze);
  }
  basket(k,stove,.419,1.796,-.1,.382,.19,.219);
  rod(stove,[-.667,1.623,-.126],[.667,1.623,-.126],.012,bronze);
  for(const x of [-.661,.661])rod(stove,[x,1.62,-.215],[x,1.62,-.122],.013,bronze);
  for(const [i,x] of [-.509,-.166,.018,.211,.453].entries()){
    rod(stove,[x,1.625,-.129],[x,1.634,-.095],.006,bronze);
    rod(stove,[x,1.634,-.095],[x,1.562,-.094],.006,bronze);
    rod(stove,[x,1.588,-.093],[x,1.408,-.089],.013,i===0?chestnut:hinoki);
    if(i===0){
      for(const [z,r,tint] of [[-.089,.113,'#ad5a35'],[-.061,.105,'#593c32'],[-.047,.091,'#885337']])
        cyl(stove,x,1.352,z,r,r,.024,tint,{segments:24}).rotation.x=Math.PI/2;
    }else if(i===1||i===2)k.orb(stove,x,1.376,-.084,.045,.070,.021,i===1?'#d89d5a':'#af6a3b');
    else {
      soft(stove,x,1.352,-.084,i===3?.108:.183,i===3?.152:.20,.034,.015,i===3?'#b9a989':sugi);
      if(i===3)for(const dx of [-.026,0,.026])box(stove,x+dx,1.356,-.063,.008,.076,.006,bronze);
    }
  }

  // Drying rack and vertically stacked porcelain plates.
  for(const s of [-1,1]){
    box(sink,.439,.878,s*.117,.376,.030,.026,chestnut);
    for(const dx of [-.163,.163])box(sink,.44+dx,.94,s*.124,.026,.181,.026,sugi);
    rod(sink,[.279,1.006,s*.124],[.601,1.006,s*.124],.009,sugi);
  }
  for(let i=0;i<4;i++){
    const x=.332+i*.064;
    cyl(sink,x,.981,-.008,.094,.112,.026,i%2?'#99b5a7':'#eadaba',{segments:18}).rotation.z=1.52;
    box(sink,x,.892,0,.015,.017,.232,bronze);
  }
  // A bowl, lidded basket and produce give the broad fridge top a silhouette.
  basket(k,fridge,-.108,1.85,-.02,.419,.207,.363);
  soft(fridge,-.106,2.064,-.02,.404,.042,.359,.019,'#a87543');
  k.plant(fridge,.195,1.838,.037,.505);
  for(const [x,y,tint] of [[-.144,1.568,madder],[.134,1.504,glaze],[.236,1.509,'#c4933e']])
    cyl(fridge,x,y,.377,.023,.023,.014,tint,{segments:14}).rotation.x=Math.PI/2;
  box(pantry,0,1.891,.112,1.013,.021,.048,'#ffd493',bulb);
  for(const x of [-.370,-.133,.104,.341]){
    cyl(pantry,x,.811,.003,.079,.079,.014,'#905832',{segments:16});
    box(pantry,x,.773,.083,.041,.016,.004,'#786043');
  }
  for(const x of [-.44,.44])for(const h of [.61,.70])box(prep,x,h,0,.023,.036,.456,'#804833');
  rod(prep,[-.429,.716,-.238],[.431,.716,-.238],.015,bronze);
  soft(prep,.191,.569,-.261,.236,.304,.029,.014,'#6a8284');
  for(const y of [.46,.49])box(prep,.191,y,-.278,.233,.01,.006,ivory);
}

export function finishEntry(k,{shoes,washer,desk,studyShelf,ward}){
  const {box,soft,cyl}=k;
  for(const s of [-1,1]){
    box(shoes,.586*s,.393,.225,.063,.741,.037,chestnut);
    box(washer,.384*s,.815,0,.052,1.605,.62,sugi);
    box(washer,.384*s,.788,.314,.039,1.566,.056,chestnut);
    for(const h of [.136,.523,.904])box(washer,.40*s,h,0,.034,.019,.604,chestnut);
  }
  for(const y of [.142,.401,.708])box(shoes,0,y,-.209,1.185,.229,.017,'#714b35');
  box(shoes,0,.72,.211,1.24,.045,.024,'#875038');
  box(shoes,0,.682,.156,1.116,.017,.034,'#f7bd6b',bulb);
  box(shoes,0,.074,.214,1.265,.05,.035,chestnut);
  for(const h of [1.182,1.57])box(washer,0,h,0,.857,.055,.688,'#b87a46');
  box(washer,0,1.536,.188,.679,.018,.052,'#fff0b4',bulb);
  box(washer,0,.816,-.343,.772,1.541,.028,'#72432e');
  for(let i=0;i<9;i++)box(washer,(i-4)*.083,.806,-.367,.073,1.503,.023,i%2?'#af7345':'#965731');
  basket(k,washer,-.142,1.213,.044,.357,.202,.358);
  for(let i=0;i<3;i++){
    const x=.102+.081*i,y=1.212,h=i%2?.201:.16;
    cyl(washer,x,y+h/2,.06,.036,.039,h,[ivory,glaze,'#b48e64'][i],{segments:12});
    cyl(washer,x,y+h+.015,.06,.025,.024,.031,chestnut,{segments:12});
  }
  soft(washer,.132,1.642,-.082,.338,.092,.239,.027,'#7f9b92');
  soft(washer,.14,1.708,-.071,.32,.066,.230,.027,ivory);
  k.plant(washer,-.179,1.603,.1,.554);
  basket(k,ward,-.264,1.902,-.031,.454,.213,.322);
  soft(ward,-.26,2.114,-.03,.467,.036,.335,.015,'#be884a');
  soft(ward,.25,1.939,-.023,.377,.090,.291,.039,'#70857a');
  soft(ward,.243,2.010,-.027,.356,.076,.282,.031,'#dcb887');
  // The art desk remains usable clear across the front.
  pine(k,desk,.679,.790,.103,.551);
  cyl(desk,-.220,.875,-.187,.047,.041,.148,'#42636d',{segments:12});
  for(let i=-2;i<=2;i++){
    const tip=[-.22+.02*i,1.03+i*.015,-.181+Math.cos(i)*.027];
    k.rod(desk,[-.22,.885,-.19],tip,.006,i%2?'#ba8245':'#69442d');
    k.orb(desk,...tip,.008,.021,.008,bronze);
  }
  box(studyShelf,0,.624,-.168,.946,1.233,.021,'#7a5033');
  for(const dy of [.421,.787,1.223])box(studyShelf,0,dy,.105,.924,.012,.066,'#ffe0a7',bulb);
}

export function finishBath(k,{bath,vanity}){
  const {box,cyl,rod,soft,orb}=k;
  // Hinoki staves and two dark hoops surround the enamel liner.
  for(const s of [-1,1]){
    for(let i=-9;i<=9;i++)box(bath,i*.089,.328,s*.515,.086,.516,.029,
      ['#b27a48','#c9905d','#d29e6a','#c08c56'][(i+9)%4]);
    for(let i=-5;i<=5;i++)box(bath,s*.865,.328,i*.092,.029,.516,.089,
      i%2?'#cc9259':'#d4a168');
    for(const h of [.124,.501]){
      box(bath,0,h,s*.531,1.757,.036,.013,bronze);
      box(bath,s*.881,h,0,.013,.036,1.068,bronze);
    }
  }
  // A cedar pail, ladle and warm paper nightlight stand on the closed leaf.
  cyl(bath,-.578,.731,-.091,.112,.096,.145,hinoki,{segments:16});
  cyl(bath,-.578,.804,-.091,.101,.101,.006,'#8f6038',{segments:16});
  for(const [r,y] of [[.103,.69],[.111,.777]])cyl(bath,-.578,y,-.091,r,r,.012,bronze,{segments:16});
  rod(bath,[-.627,.817,-.177],[-.454,.823,.057],.009,sugi);
  cyl(bath,-.624,.822,-.171,.049,.042,.055,'#e9bc72',{segments:14});
  for(let i=-6;i<=6;i++)box(bath,i*.105,.033,-.840,.096,.045,.484,i%2?'#b28154':'#c89058');
  for(const x of [-.577,.568])box(bath,x,.018,-.84,.040,.024,.45,'#634231');
  // A few yuzu float in the free corner, away from Coo's bathing anchor.
  for(const [x,z,scale] of [[.503,.186,1],[.613,.069,.83],[.434,-.058,.88],[-.186,-.237,.95]]){
    const r=scale*.051;
    orb(bath,x,.489,z,r,r*.93,r,'#ffb72e');
    orb(bath,x,.486+r*.97,z,.010,.005,.010,'#77732e');
    const leaf=orb(bath,x+.022,.487+r*.95,z-.006,.024,.006,.010,'#698537');leaf.rotation.z=-.34;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(r+.021,.0026,4,18),k.mat('#d3efe0'));
    ring.position.set(x,.476,z);ring.rotation.x=-Math.PI/2;bath.add(ring);
  }
  // A cedar mirror frame and the open slats of the washstand.
  for(const s of [-1,1]){
    box(vanity,s*.255,1.385,-.169,.030,.587,.031,sugi);
    box(vanity,0,1.385+s*.284,-.159,.552,.034,.056,chestnut);
    for(let i=-2;i<=2;i++)box(vanity,s*.16+i*.053,.392,.231,.039,.482,.019,sugi);
  }
  box(vanity,0,1.094,-.135,.579,.042,.172,sugi);
  box(vanity,0,.107,.207,.642,.058,.058,chestnut);
  soft(vanity,-.287,.883,.016,.091,.121,.094,.021,'#a46c4d');
  cyl(vanity,-.287,.960,.016,.026,.026,.05,bronze,{segments:12});
  box(vanity,-.282,.985,.031,.031,.014,.066,bronze);
}

// Palm-sized glazed figurine on the top shelf.
function luckyCat(k,g,x,y,z){
  const a=new THREE.Group();a.position.set(x,y,z);g.add(a);a.rotation.y=-.21;
  const {orb,cyl,rod}=k,ink='#483124';
  cyl(a,0,.009,0,.093,.094,.018,madder,{segments:14});
  orb(a,0,.078,0,.068,.076,.059,ivory);
  orb(a,0,.165,0,.074,.062,.062,'#fff3d2');
  for(const s of [-1,1]){
    cyl(a,.043*s,.217,0,.003,.031,.055,ivory,{segments:7});
    cyl(a,.043*s,.219,.018,.002,.018,.034,madder,{segments:7});
    orb(a,s*.033,.027,.045,.029,.021,.028,ivory);
    rod(a,[s*.017,.169,.060],[s*.026,.174,.06],.003,ink);
    rod(a,[s*.026,.174,.060],[s*.037,.169,.054],.003,ink);
    for(const dy of [.143,.15])rod(a,[s*.031,dy,.052],[s*.058,dy,.038],.002,ink);
  }
  orb(a,0,.154,.062,.006,.004,.004,madder);
  cyl(a,0,.116,0,.053,.06,.014,madder,{segments:12});
  orb(a,0,.112,.057,.014,.014,.013,'#ffbc29');
  orb(a,-.066,.124,.02,.023,.056,.028,ivory).rotation.z=.17;
  orb(a,-.078,.173,.033,.029,.027,.024,ivory);
  orb(a,.036,.073,.053,.022,.032,.012,'#e8a230');
  orb(a,.057,.089,.050,.022,.022,.024,ivory);
}

export function finishTeaCorner(k,{sideboard,bench,media,dining}){
  const {box,cyl,rod,orb}=k;
  luckyCat(k,sideboard,-.083,1.557,-.079);
  for(const x of [-.673,.673]){
    box(sideboard,x,1.181,-.129,.021,.727,.021,chestnut);
    box(sideboard,x,1.517,-.121,.129,.055,.106,chestnut);
  }
  box(sideboard,0,1.475,-.108,1.387,.031,.089,bronze);
  box(sideboard,0,1.444,-.075,1.266,.022,.043,'#ffe9ae',bulb);
  for(const x of [-.485,-.292,-.10,.093]){
    rod(sideboard,[x,1.462,-.068],[x,1.34,-.041],.006,bronze);
    const tint=x>-.2?glaze:ivory;
    cyl(sideboard,x,1.335,-.041,.053,.044,.103,tint,{segments:15});
    cyl(sideboard,x,1.388,-.041,.048,.048,.005,bronze,{segments:15});
    cyl(sideboard,x,1.332,-.041,.051,.051,.012,'#ac653d',{segments:15});
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.031,.006,5,12),k.mat(tint));
    ring.position.set(x+.049,1.341,-.048);sideboard.add(ring);
  }
  for(const x of [-.747,.747])box(sideboard,x,.392,-.172,.049,.617,.039,chestnut);
  for(let i=0;i<17;i++)box(sideboard,(i-8)*.082,.398,-.181,.064,.536,.017,i%2?'#ac754b':'#885438');
  for(const s of [-1,1])box(dining,0,.666,s*.362,1.316,.078,.054,'#9b5d35');
  // Slats beneath the window bench catch the pool from the paper pendants.
  box(bench,0,.277,0,1.134,.089,.345,'#704635');
  for(let i=0;i<6;i++)box(bench,0,.103,i*.055-.135,1.13,.023,.038,sugi);
  for(const [i,tint] of [indigo,'#b3784f','#688778'].entries()){
    k.book(bench,.192,.116+i*.037,-.005,.365-i*.019,.037,.258,tint);
  }
  // A flower stem and stoneware bud vase in the alcove under the gold screen.
  cyl(media,.634,.494,-.254,.046,.073,.116,'#426663',{segments:16});
  cyl(media,.634,.566,-.254,.029,.038,.039,'#527b71',{segments:16});
  for(const s of [-1,1]){
    rod(media,[.634,.578,-.254],[.634+s*.059,.674+s*.025,-.27],.004,'#485942');
    orb(media,.634+s*.047,.647,-.273,.021,.044,.010,'#526434').rotation.z=-s*.9;
    orb(media,.634+s*.062,.683+s*.025,-.27,.031,.032,.025,s===1?'#c53626':ivory);
  }
}
