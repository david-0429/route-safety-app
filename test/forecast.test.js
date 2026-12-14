import test from 'node:test';
import assert from 'node:assert/strict';
import { gridFromCoordinates, forecastBase, parseForecast } from '../src/services/forecast.js';

test('KMA grid: Seoul city hall maps to grid 60,127',()=>{
 assert.deepEqual(gridFromCoordinates(126.978,37.5665),{nx:60,ny:127});
 assert.equal(gridFromCoordinates(0,0),null);
});
test('KMA base uses Korea time with publication buffer',()=>{
 assert.deepEqual(forecastBase(Date.UTC(2026,11,14,4,0)),{date:'20261214',time:'1100'});
 assert.deepEqual(forecastBase(Date.UTC(2026,11,13,15,0)),{date:'20261213',time:'2300'});
});
test('KMA forecast selects target hour and leaves missing values unset',()=>{
 const base={date:'20261214',time:'1100'};
 const items=[
  {fcstDate:'20261214',fcstTime:'1300',category:'TMP',fcstValue:'-3'},
  {fcstDate:'20261214',fcstTime:'1400',category:'TMP',fcstValue:'-2'},
  {fcstDate:'20261214',fcstTime:'1400',category:'POP',fcstValue:'70'},
  {fcstDate:'20261214',fcstTime:'1400',category:'SNO',fcstValue:'적설없음'},
  {fcstDate:'20261214',fcstTime:'1400',category:'SKY',fcstValue:'4'}
 ];
 const w=parseForecast(items,base,Date.UTC(2026,11,14,4,5));
 assert.equal(w.temperatureC,-2);assert.equal(w.precipitationProbability,70);
 assert.equal(w.snowCm,0);assert.equal(w.sky,'흐림');assert.equal(w.windMs,null);
 assert.equal(w.observation,false);assert.equal(w.forecastAt,'20261214T14:00:00+09:00');
 assert.equal(parseForecast([],base),null);
});
