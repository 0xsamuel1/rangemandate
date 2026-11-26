// Educational model. Prices are exogenous, fees use assumed routed volume.
export function replay(prices,{rebalance=false,deposit=10000,feeBps=30,volume=5000,gas=2}={}) {
 let lower=prices[0]*.94,upper=prices[0]*1.06,liquidity=0,cash=deposit,token=0,fees=0,cost=0,trades=0,active=0;
 function amounts(price){const a=Math.sqrt(lower),b=Math.sqrt(upper),s=Math.sqrt(Math.max(lower,Math.min(upper,price)));return [liquidity*(1/s-1/b),liquidity*(s-a)];}
 function enter(price){const a=Math.sqrt(lower),b=Math.sqrt(upper),s=Math.sqrt(price);liquidity=cash/(price*(1/s-1/b)+(s-a));cash=0;}
 enter(prices[0]);
 const values=[];
 for(const price of prices){
  if(price>=lower&&price<upper){active++;fees+=volume*feeBps/10000;}
  else if(rebalance){const [x,y]=amounts(price);cash=x*price+y-gas;cost+=gas;trades++;lower=price*.94;upper=price*1.06;enter(price);}
  const [x,y]=amounts(price);token=x;values.push(x*price+y+fees);
 }
 return {value:values.at(-1),fees,cost,trades,timeInRange:100*active/prices.length,values,token};
}
