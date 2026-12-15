// Experimental comparative indicator, NOT an accident probability or validated safety score.
// Inputs are route-specific real Kakao congestion, KMA forecasts, static MOIS
// winter vulnerability inventory and historic KOROAD truck hotspots.
// Missing inputs -> no score; never silently substitute demonstration values.
const clamp=x=>Math.max(0,Math.min(1,x));
const round=x=>Math.round(x*10)/10;
export function experimentalRouteScore(route,vehicleClass='heavy'){
 const e=route?.environment;
 if(!e||e.sources?.traffic!=='kakao'||e.sources?.weather!=='kma_forecast'||
    e.sources?.winter!=='administrative_inventory')return null;
 const heavy=vehicleClass!=='light';
 const history=heavy?e.truck:e.accidentHistory?.general;
 if(heavy?e.sources?.truck!=='koroad_historical_hotspots':history?.status!=='ok')return null;
 const km=route.distanceM/1000,weather=e.weather,winter=e.winter,truck=history;
 const traffic=e.traffic;
 if(!Number.isFinite(km)||km<=0||!weather||!winter||!truck||
   !Number.isFinite(truck.count)||!Number.isFinite(winter.counts?.ice)||
   !Number.isFinite(winter.counts?.snow)||!Number.isFinite(weather.precipitationProbability)||
   !Number.isFinite(weather.temperatureC))return null;
 const covered=traffic.free+traffic.slow+traffic.heavy;
 if(!Number.isFinite(covered)||covered<=0||covered/route.distanceM<0.8)return null;
 // Fixed prototype weights (traffic 25, forecast 20, winter reference 20, truck history 35).
 // Counts are scaled by route distance; figures are not calibrated on outcome data.
 const trafficFactor=clamp((traffic.slow*.45+traffic.heavy)/covered);
 const weatherFactor=clamp(.5*weather.precipitationProbability/100+
   .3*clamp(-weather.temperatureC/8)+
   .2*clamp(Number.isFinite(weather.windMs)?weather.windMs/15:0));
 const winterFactor=clamp(1-Math.exp(-(winter.counts.ice+winter.counts.snow*.6)/(km*.15)));
 const truckFactor=clamp(1-Math.exp(-truck.count/(km*.08)));
 const factors={traffic:round(trafficFactor*100),forecast:round(weatherFactor*100),winter:round(winterFactor*100),truck:round(truckFactor*100)};
 const points={traffic:round(25*trafficFactor),forecast:round(20*weatherFactor),winter:round(20*winterFactor),truck:round(35*truckFactor)};
 return {score:Math.round(100-(25*trafficFactor+20*weatherFactor+20*winterFactor+35*truckFactor)),status:'experimental',factors,points,version:'comparative-prototype-v1',accidentSource:heavy?'truck':'general',validated:false};
}
