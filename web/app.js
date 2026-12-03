import {replay} from './replay.js';
import './wallet.js';
const $ = id => document.getElementById(id);
let state;
const initial = () => ({balance:1000,tick:0,lower:-300,upper:300,active:true,clock:0,next:0,history:[0],logs:[{time:0,text:'Demo vault opened with 1,000 USDC and a −300 to +300 position.'}]});
const money = n => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(n);
function log(text){state.logs.unshift({time:state.clock,text});state.logs=state.logs.slice(0,6);}
function validate(){const lower=Number($('lower').value),upper=Number($('upper').value);return [{ok:lower<upper,text:'Lower tick is below upper tick'},{ok:lower>=-900&&upper<=900,text:'Position stays inside allowed ticks'},{ok:upper-lower>=240,text:'Range is at least 240 ticks wide'},{ok:state.clock>=state.next,text:state.clock<state.next?`Cooldown · ${state.next-state.clock}s remaining`:'Cooldown complete'},{ok:state.balance>0,text:'Vault has demo funds'}];}
function render(){
 $('balance').textContent=money(state.balance);$('price').textContent=money(3000*1.0001**state.tick);$('status').textContent=!state.active?'Idle':state.tick>=state.lower&&state.tick<state.upper?'In range':'Out of range';
 $('lowerValue').textContent=$('lower').value;$('upperValue').textContent=$('upper').value;
 $('checks').replaceChildren(...validate().map(rule=>{const el=document.createElement('div');el.className=rule.ok?'pass':'fail';el.textContent=`${rule.ok?'✓':'×'} ${rule.text}`;return el;}));
 $('logs').replaceChildren(...state.logs.map(entry=>{const row=document.createElement('div');row.className='log';const time=document.createElement('time');time.textContent=`T+${entry.time}s`;const text=document.createElement('span');text.textContent=entry.text;row.append(time,text);return row;}));
 const chart = $('chart');
 if (!chart) return;
 const y=t=>225-(t+1800)/3600*200;
 const points=state.history.map((t,i)=>`${30+i*640/Math.max(state.history.length-1,1)},${y(t)}`).join(' ');
 chart.innerHTML=`<defs><pattern id="grid" width="70" height="45" patternUnits="userSpaceOnUse"><path d="M 70 0 L 0 0 0 45" fill="none" stroke="#273144" stroke-width=".6"/></pattern></defs><rect width="700" height="250" fill="url(#grid)"/><rect x="30" y="${y(300)}" width="640" height="${y(-300)-y(300)}" fill="#a591ff" opacity=".13"/>${state.active?`<rect x="30" y="${y(state.upper)}" width="640" height="${y(state.lower)-y(state.upper)}" fill="#bbf870" opacity=".13"/><path d="M30 ${y(state.upper)}H670 M30 ${y(state.lower)}H670" stroke="#bbf870" stroke-dasharray="5 5"/>`:''}<polyline points="${points}" fill="none" stroke="#e9eef6" stroke-width="3"/><circle cx="${state.history.length>1?670:30}" cy="${y(state.tick)}" r="5" fill="#bbf870"/>`;
}
function move(amount){state.tick=Math.max(-1800,Math.min(1800,state.tick+amount));state.clock+=15;state.history.push(state.tick);state.history=state.history.slice(-20);log(`Reference price moved to ${money(3000*1.0001**state.tick)}.`);render();}
function initPlayground() {
 if (!document.querySelector('[data-page="playground"]')) return;
 for(const button of document.querySelectorAll('[data-move]'))button.onclick=()=>move(Number(button.dataset.move));
$('reversal').onclick=()=>move(state.tick>0?-900:900);
$('lower').oninput=render;$('upper').oninput=render;
$('rebalance').onclick=()=>{const failure=validate().find(rule=>!rule.ok);if(failure){$('message').textContent=`Rejected · ${failure.text}. Existing position retained.`;log('Rebalance rejected. Previous position retained.');}else{state.lower=Number($('lower').value);state.upper=Number($('upper').value);state.active=true;state.next=state.clock+60;$('message').textContent='Simulated rebalance accepted. The updated range is shown on the chart.';log(`Managed range changed to ${state.lower} through ${state.upper}.`);}render();};
$('advance').onclick=()=>{state.clock+=60;$('message').textContent='Demo clock advanced by 60 seconds.';render();};
function role(depositor){$('depositorPanel').hidden=!depositor;$('curatorPanel').hidden=depositor;$('curatorTab').setAttribute('aria-pressed',String(!depositor));$('depositorTab').setAttribute('aria-pressed',String(depositor));$('message').textContent='';}
$('curatorTab').onclick=()=>role(false);$('depositorTab').onclick=()=>role(true);
$('deposit').onclick=()=>{const amount=Number($('amount').value);if(!Number.isFinite(amount)||amount<=0||amount>1000000){$('message').textContent='Enter an amount between 1 and 1,000,000.';return;}state.balance+=amount;log(`Added ${money(amount)} in simulated funds.`);$('message').textContent='Demo funds added. The curator can now propose a position.';render();};
$('withdraw').onclick=()=>{log(`Withdrew ${money(state.balance)} in simulated funds. Position closed.`);state.balance=0;state.active=false;$('message').textContent='Full simulated withdrawal completed.';render();};
$('reset').onclick=()=>{state=initial();$('lower').value=-300;$('upper').value=300;$('message').textContent='Demo reset.';render();};
state=initial();render();

function compare(){const paths={trend:[3000,3100,3200,3300,3400,3500,3600],reverse:[3000,3200,3400,3600,3300,3100,3000],sideways:[3000,3050,2950,3100,3000,2900,3000]};const prices=paths[$('scenario').value];const passive=replay(prices),managed=replay(prices,{rebalance:true});const rows=[['Ending value',money(passive.value),money(managed.value)],['Modeled fees',money(passive.fees),money(managed.fees)],['Rebalance costs',money(passive.cost),money(managed.cost)],['Time in range',passive.timeInRange.toFixed(0)+'%',managed.timeInRange.toFixed(0)+'%'],['Rebalances',passive.trades,managed.trades]];$('comparison').replaceChildren(...rows.map(row=>{const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=value;tr.append(td);}return tr;}));}
$('scenario').onchange=compare;compare();
}

function showRoute() {
 const route = location.pathname.replace(/index\.html$/, '').replace(/^\/+|\/+$/g, '');
 const page = ['app', 'faucet', 'playground'].includes(route) ? route : 'home';
 for (const section of document.querySelectorAll('[data-page]')) section.hidden = section.dataset.page !== page;
 for (const link of document.querySelectorAll('nav a')) {
  if (link.pathname === '/' + page + '/') link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
 }
 if (page === 'playground') initPlayground();
 if (page === 'app') document.dispatchEvent(new Event('open-vault-app'));
}
showRoute();
