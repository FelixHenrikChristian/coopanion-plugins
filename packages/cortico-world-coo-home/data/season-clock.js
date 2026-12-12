// No location, web service, or continuously running timer. Local civil time is
// intentional. The same six-hour weather block survives closing the World.
export const ATMOSPHERE={
  season:{auto:'跟随日期',spring:'春 · 樱花',summer:'夏 · 浓绿',autumn:'秋 · 红叶',winter:'冬 · 霜雪'},
  weather:{auto:'自动变化',clear:'晴夜',rain:'雨夜',snow:'雪夜'},
  holiday:{auto:'跟随日期',none:'无装饰',christmas:'圣诞节',newyear:'新年'}
};
export function atmosphereOptions(raw={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!Object.hasOwn(ATMOSPHERE,k)))throw Error('Invalid atmosphere options.');
  return Object.fromEntries(Object.entries(ATMOSPHERE).map(([key,allowed])=>{
    const value=raw[key]===undefined?'auto':raw[key];
    if(typeof value!=='string'||!Object.hasOwn(allowed,value))throw Error('Invalid atmosphere option.');
    return [key,value];
  }));
}
export function resolveAtmosphere(overrides={},date=new Date()){
  const options=atmosphereOptions(overrides);
  const month=date.getMonth()+1,day=date.getDate();
  const winterHoliday=month===12&&day<=26?'christmas':month===12&&day===31||month===1&&day<=7?'newyear':'none';
  const current=['winter','spring','summer','autumn','winter'][Math.floor(month/3)];
  const season=options.season==='auto'?current:options.season;
  const holiday=options.holiday==='auto'?(season==='winter'?winterHoliday:'none'):options.holiday;
  const block=Math.floor(Date.UTC(date.getFullYear(),month-1,day)/86400000)*4+Math.floor(date.getHours()/6);
  const damp=(Math.imul(block,2654435761)>>>0)%100<58;
  const forecast=holiday!=='none'?'snow':damp?(season==='winter'?'snow':'rain'):'clear';
  return {season,weather:options.weather==='auto'?forecast:options.weather,holiday};
}
