// Small block prints on the paper already mounted over the corridor cabinet.
// Coordinates are in the original print's 192 x 240 paper space.
const ink='#253344', cream='#f8d99a', sea='#86beb1', rust='#b95b43';

function polygon(c,color,points){
  c.fillStyle=color;c.beginPath();c.moveTo(...points[0]);
  for(const point of points.slice(1))c.lineTo(...point);
  c.closePath();c.fill();
}
function rect(c,color,x,y,w,h){c.fillStyle=color;c.fillRect(x,y,w,h);}
function disc(c,color,x,y,r){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
function cable(c,x0,y0,x1,y1,x2,y2){
  c.strokeStyle=ink;c.lineWidth=1.5;c.beginPath();c.moveTo(x0,y0);c.quadraticCurveTo(x1,y1,x2,y2);c.stroke();
}
function reflections(c,x,y,width,color){
  for(const [offset,scale,shift] of [[0,.68,0],[4,1,-.08],[9,.42,.12],[15,.72,-.06],[22,.27,.2]]){
    rect(c,color,x-width*scale/2+width*shift,y+offset,width*scale,1.4);
  }
}

function market(c){
  rect(c,'#485974',0,0,192,240);
  disc(c,'#b4bbbd',147,44,19);
  polygon(c,'#384755',[[0,91],[29,80],[51,82],[51,73],[81,73],[81,88],[116,83],[116,71],[193,71],[193,160],[0,160]]);
  cable(c,0,31,77,78,194,45);cable(c,0,35,97,81,194,49);
  rect(c,'#45525a',0,143,192,97);
  // The mint sign, warm windows and the vermilion drink machine identify Amane Mart.
  polygon(c,ink,[[18,108],[112,83],[158,99],[158,147],[113,164],[18,149]]);
  polygon(c,cream,[[23,112],[111,91],[111,102],[23,123]]);
  polygon(c,sea,[[23,121],[111,100],[111,104],[23,125]]);
  polygon(c,'#cc9b67',[[116,93],[154,102],[154,111],[116,103]]);
  polygon(c,'#f1c57b',[[26,127],[108,108],[108,148],[26,141]]);
  for(const x of [46,67,84])rect(c,ink,x,122-(x-46)*.22,2.4,21+(x-46)*.3);
  for(let i=0;i<12;i++){
    const x=29+6*i,y=138-i*.52;
    rect(c,i%3?'#9e7658':'#74988f',x,y,3.6,3.8);
  }
  polygon(c,'#718b88',[[116,107],[151,115],[151,143],[116,151]]);
  polygon(c,rust,[[138,133],[153,131],[153,155],[138,158]]);
  rect(c,cream,140,135,10,8);rect(c,ink,145,149,4,2);
  rect(c,'#d4c8a8',159,70,2,75);rect(c,sea,150,65,20,16);
  rect(c,cream,152,67,16,9);
  reflections(c,77,163,71,'#c8aa7c');reflections(c,146,171,26,'#b47565');
}

function teahouse(c){
  rect(c,'#426764',0,0,192,240);
  disc(c,'#c3b78c',133,48,16);
  for(const [x,y,r] of [[7,71,32],[38,61,26],[172,67,27],[187,50,20]])disc(c,'#314e50',x,y,r);
  rect(c,'#454955',0,159,192,81);
  rect(c,'#8a6248',31,109,125,61);
  polygon(c,ink,[[13,113],[52,70],[129,83],[170,111],[161,115],[45,103]]);
  polygon(c,'#617375',[[20,108],[53,73],[125,85],[157,103],[46,98]]);
  for(let i=0;i<7;i++)polygon(c,'#394c51',[[51+i*10,77+i],[53+i*10,77+i],[36+i*15,99+i],[33+i*15,99+i]]);
  rect(c,ink,36,112,112,48);rect(c,'#eac17b',41,118,48,35);rect(c,'#f4d99c',94,118,47,35);
  for(const x of [51,71,104,121])rect(c,'#8d6950',x,118,2,35);
  rect(c,'#86634f',40,136,101,2);rect(c,'#604f43',29,157,126,6);
  // Three indigo noren panels above the sliding door and a ribbed paper lantern.
  for(const x of [76,84,92])rect(c,'#44696b',x,115,7,14-Math.abs(84-x)*.20);
  rect(c,ink,152,87,2,29);disc(c,cream,153,126,10);
  for(const y of [119,124,129,133])rect(c,'#cea478',146.5,y,13,1);
  rect(c,ink,149,115,8,2);rect(c,ink,150,135,6,2);
  reflections(c,84,167,69,'#b59a72');reflections(c,151,175,28,'#dbbd88');
}

function crossing(c){
  rect(c,'#565f7b',0,0,192,240);
  polygon(c,'#41495e',[[0,91],[34,72],[70,73],[70,63],[105,63],[105,77],[143,69],[192,75],[192,148],[0,148]]);
  rect(c,'#7f7376',11,93,39,46);rect(c,'#394856',57,76,49,62);
  rect(c,'#384c59',118,88,69,53);
  for(const [x,y,w] of [[19,103,12],[37,103,5],[66,89,6],[84,89,11],[128,102,12],[154,103,18]])rect(c,'#d7ad79',x,y,w,8);
  rect(c,'#577878',117,117,72,6);rect(c,'#444658',0,139,192,101);
  polygon(c,'#63767c',[[0,138],[67,136],[180,144],[192,153],[90,145],[0,148]]);
  // Unequal distances and widening stripes pull the eye across the wet narrow street.
  for(const [x,y,w,h] of [[80,146,14,3],[72,153,23,4],[58,163,36,6],[38,178,57,8],[12,197,83,11]]){
    polygon(c,'#d2cbb3',[[x,y],[x+w,y+2],[x+w+10,y+h+2],[x-5,y+h]]);
  }
  cable(c,0,27,83,66,191,45);cable(c,0,31,86,70,191,49);
  rect(c,ink,138,34,4,115);rect(c,ink,90,56,52,3);
  polygon(c,ink,[[91,53],[122,53],[119,70],[88,70]]);
  for(const [x,color] of [[96,'#c3d3a7'],[105,'#7a7164'],[114,'#885f60']])disc(c,color,x,62,3.1);
  reflections(c,145,155,27,'#8bbab0');
}

function flowering(c,maple=false){
  const leaves=maple?['#cb4036','#e96528','#eda750','#9d3d34']:['#f9dfcb','#ffa8ae','#d97089','#ed97ac'];
  rect(c,maple?'#243c53':'#75949a',0,0,192,240);
  disc(c,maple?'#ffe3aa':'#fce6cd',124,66,31);
  for(const [y,color] of [[91,'#546973'],[104,'#344e57'],[121,'#233843']]){
    polygon(c,color,[[0,y-24],[33,y-8],[62,y-15],[97,y+2],[145,y-15],[192,y-3],[192,210],[0,210]]);
  }
  if(maple){
    rect(c,'#395164',0,140,192,80);
    for(let i=0;i<12;i++)rect(c,i%2?cream:'#b27b5c',106+Math.sin(i*3)*7,145+5*i,28+i*1.8,1.65);
    for(const y of [116,126])rect(c,rust,5,y,127,4);
    for(let x=10;x<133;x+=20)rect(c,'#ad4836',x,111,4,39);
    rect(c,ink,5,135,126,6);
  }else{
    polygon(c,'#e9b892',[[97,120],[108,120],[155,208],[24,208]]);
    for(let i=0;i<6;i++){
      const l=1+i*.36,x=107+6*l*l,y=127+6*l*l;
      rect(c,ink,x,y-16*l,l*1.5,16*l);rect(c,cream,x-2.3*l,y-20*l,6*l,7*l);
      rect(c,rust,x-4*l,y-20*l,9*l,2*l);
    }
  }
  for(const side of [-1,1]){
    c.save();if(side===1){c.translate(192,0);c.scale(-1,1);c.translate(0,-42);}
    polygon(c,ink,[[0,183],[30,164],[26,92],[86,39],[35,66],[50,33],[6,76]]);
    for(let j=0;j<75;j++){
      const x=(j*61)%112,y=(j*43)%77+14-x/6;
      disc(c,leaves[j%4],x,y,4+j%11);
    }
    c.restore();
  }
  for(let i=0;i<33;i++){
    c.save();c.translate(9+i*31%174,67+i*67%141);c.rotate(i*.76);
    polygon(c,leaves[i%4],[[0,-3],[2,1],[0,4],[-2,0]]);c.restore();
  }
}
function hanabi(c){
  rect(c,'#24304b',0,0,192,240);
  for(const [x,y,r,colors] of [[70,72,59,['#f5d690','#ee7550']],[148,39,27,['#f2dacc','#93cacc']],[134,103,36,['#e19baa','#ffc271']]]){
    for(let i=0;i<30;i++){
      const a=i*Math.PI/15;
      for(let n=1;n<=6;n++){
        const t=n/6,rad=r*t*(i%2?.86:1);
        disc(c,colors[n>4?1:0],x+Math.cos(a)*rad,y+Math.sin(a)*rad+r*t*t*.21,n===6?1.62:.92);
      }
    }
  }
  rect(c,'#36526a',0,154,192,64);
  for(let x=9;x<189;x+=14){
    const y=143+6*Math.cos(x);
    rect(c,ink,x,y,14,158-y);rect(c,cream,x+3,y+4,5,5);
  }
  for(let i=0;i<5;i++)reflections(c,32+i*29,162+i%2*11,24,i%2?'#d56c42':'#e6ad77');
  polygon(c,ink,[[42,186],[114,186],[103,196],[54,195]]);
  rect(c,ink,54,169,51,4);
  for(let x=61;x<=101;x+=11)rect(c,rust,x,173,7,11);
}
function winter(c){
  rect(c,'#264464',0,0,192,240);
  disc(c,'#f7dc9a',146,43,21);rect(c,'#a2bfce',0,164,192,57);
  for(const [x,y] of [[-9,120],[48,99],[130,123]]){
    rect(c,'#934d47',x,y,66,50);rect(c,'#cee0e2',x-4,y-7,74,9);
    for(let i=0;i<3;i++)rect(c,cream,x+5+i*20,y+6,12,27);
  }
  polygon(c,'#e4e9e2',[[11,180],[130,166],[191,171],[192,221],[11,221]]);
  rect(c,ink,91,151,13,39);
  for(let j=4;j>=0;j--){
    const w=j*8+20,y=40+21*j;
    polygon(c,'#18514c',[[96,y],[96+w,y+51],[96-w,y+51]]);
    polygon(c,'#edf3ec',[[96,y],[96+w*.82,y+40],[98,y+29],[96-w*.82,y+40]]);
    for(let i=-1;i<2;i++)disc(c,i===0?'#e6533a':cream,96+w*i*.6,y+44,3);
  }
  polygon(c,'#ffd37f',Array.from({length:10},(_,i)=>[96+Math.sin(i*Math.PI/5)*(i%2?6:13),36-Math.cos(i*Math.PI/5)*(i%2?6:13)]));
  rect(c,rust,58,170,27,22);rect(c,cream,69,170,4,22);
  for(let i=0;i<74;i++)disc(c,'#fff8ed',i*89%176+10,17+i*67%179,.6+i%4*.46);
}

const designs=new Map([
  ['rainy-market',{title:'雨音マート',draw:market}],
  ['tea-eaves',{title:'灯乃庭',draw:teahouse}],
  ['evening-crossing',{title:'宵の横断歩道',draw:crossing}],
  ['sakura-path',{title:'花見小径',draw:flowering,dry:true}],
  ['summer-lights',{title:'川の花火',draw:hanabi,dry:true}],
  ['maple-moon',{title:'紅葉月夜',draw:c=>flowering(c,true),dry:true}],
  ['snowy-tree',{title:'聖夜の初雪',draw:winter,dry:true}],
]);

function drawPostcard(c,design){
  rect(c,'#eee2c7',0,0,192,240);
  c.save();c.beginPath();c.rect(12,12,168,196);c.clip();
  design.draw(c);
  c.strokeStyle='#d9e2db';c.lineWidth=.7;c.globalAlpha=.32;c.beginPath();
  if(!design.dry)for(let i=0;i<44;i++){
    const x=11+(i*59)%173,y=9+(i*31)%190;c.moveTo(x,y);c.lineTo(x-2,y+6);
  }
  c.stroke();c.restore();
  c.fillStyle='#514c46';c.font='12px "Yu Mincho","Microsoft YaHei",serif';c.fillText(design.title,13,226);
  rect(c,rust,157,216,18,13);c.fillStyle='#fff0d5';c.font='bold 8px Georgia,serif';c.fillText('coo',159.3,225);
}

// The journal and the print on the wall share a single illustration.
export function paintPostcard(canvas,id){
  if(!designs.has(id))throw new RangeError('Unknown postcard');
  canvas.width=192;canvas.height=240;
  drawPostcard(canvas.getContext('2d'),designs.get(id));
}

export function createGalleryPostcard(texture,drawOriginal){
  let current=null;
  return {
    getGalleryPostcard:()=>current,
    setGalleryPostcard(id){
      if(id!==null&&!designs.has(id))throw new RangeError('Unknown gallery postcard');
      if(id===current)return current;
      const c=texture.image.getContext('2d');
      c.save();
      try{
        if(id===null)drawOriginal();
        else drawPostcard(c,designs.get(id));
      }finally{c.restore();}
      texture.needsUpdate=true;current=id;return current;
    },
  };
}
