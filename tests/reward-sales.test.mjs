import test from "node:test";
import assert from "node:assert/strict";
import { prepareSale, isOneOffId } from "../lib/sales.mjs";
import { exportWorkbook, readWorkbook } from "../lib/salesWorkbook.mjs";

const product={name:"PF",price:1290,quantity:1};
const base={_id:"a".repeat(24),status:"delivered",pricingVersion:2,subtotal:1290,discountAmount:64.5,total:1225.5,shippingCost:480,totalWithShipping:1705.5,products:[product]};
const input={date:"2026-12-06",products:[{name:"PF",cost:580}]},catalog=[{name:"PF",cost:580}];
test("coupon revenue and profit exclude delivery and reflect the discount",()=>{
  const result=prepareSale(base,input,catalog);
  assert.equal(result.revenue,1225.5);assert.equal(result.profit,645.5);assert.equal(result.rows[0].price,1225.5);
  assert.equal(prepareSale({...base,discountAmount:0,total:1290,shippingCost:0,totalWithShipping:1290},input,catalog).revenue,1290);
  assert.throws(()=>prepareSale({...base,totalWithShipping:1},input,catalog));
});
test("rounding preserves whole-paras prices, quantities, one-off IDs and workbook amounts",async()=>{
  const order={...base,subtotal:1000.5,discountAmount:50.03,total:950.47,totalWithShipping:1430.47,products:[{...product,price:333.5,quantity:3}]};
  const result=prepareSale(order,{...input,products:[{oneOff:true,cost:100}]},[]);
  assert.equal(result.revenue,950.47);assert.equal(result.profit,650.47);
  assert.equal(result.rows.reduce((sum,row)=>sum+row.quantity,0),3);
  assert.equal(new Set(result.rows.map(row=>row.id)).size,result.rows.length);
  for(const row of result.rows){assert.ok(isOneOffId(row.id));assert.equal(Math.round(row.price*100)/100,row.price);}
  const workbook=await readWorkbook(await exportWorkbook(result.rows));
  const sheet=workbook.getWorksheet("Prodaja za prenos");
  let revenue=0;result.rows.forEach((row,index)=>{revenue+=sheet.getCell(`F${index+2}`).value.result;});
  assert.equal(Math.round(revenue*100),95047);
});
