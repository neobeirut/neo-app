const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const root=process.env.FLOW_POS_ROOT||path.resolve(__dirname,'..'),ts=require('typescript');
test('Close Shift includes current branch sales and excludes other days, branches and drawers',async()=>{
 const source=fs.readFileSync(path.join(root,'src/pos/components/CloseShiftModal.tsx'),'utf8');
 const ast=ts.createSourceFile('modal.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let fn;
 function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='checkOpenEntitiesAndSales')fn=n.initializer;ts.forEachChild(n,visit);}visit(ast);assert(fn);
 const base={id:386,status:'completed',restaurant_id:'r',branch_id:'uuid',terminal_id:'term',created_at:'2026-09-28T06:00:00Z',total_amount:5,exchange_rate:89500,payment_method:'Cash USD'};
 const rows=[base,{...base,id:1,branch_id:'2',total_amount:3},{...base,id:2,branch_id:'other'},{...base,id:3,terminal_id:'other'},{...base,id:4,restaurant_id:'other'},{...base,id:5,created_at:'2026-09-27T06:00:00Z'},{...base,id:6,created_at:'2026-09-28T12:00:00Z'}];
 function from(table){let data=table==='pos_orders'?[...rows]:[];const q={select:()=>q,not:()=>q,order:()=>q,range:(a,b)=>{data=data.slice(a,b+1);return q;},eq:(k,v)=>{data=data.filter(r=>r[k]===v);return q;},in:(k,v)=>{data=data.filter(r=>v.includes(r[k]));return q;},gte:(k,v)=>{data=data.filter(r=>r[k]>=v);return q;},lt:(k,v)=>{data=data.filter(r=>r[k]<v);return q;},then:resolve=>resolve({data,error:null})};return q;}
 const paymentExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,'src/pos/services/shiftPaymentOrders.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:paymentExports,require:()=>({supabase:{from}}),Date});
 let sales;const errors=[];const noop=()=>{};
 const ctx={result:null,loadShiftPaymentOrders:paymentExports.loadShiftPaymentOrders,isScheduledCarryover:()=>false,overdueHandoverCutoff:()=>null,shift:{branch_id:'uuid',restaurant_id:'r',terminal_id:'drawer'},branchId:'uuid',externalBranchId:'2',terminalId:'term',supabase:{from},getDrawerTerminalAliases:async()=>['drawer','term'],loadShiftReportingPeriod:async()=>({startTime:'2026-09-28T05:00:00Z',endTime:'2026-09-28T12:00:00Z'}),setCheckingEntities:noop,setOpenTables:noop,setOpenOrders:noop,setSalesLbp:v=>sales=v,setOnCreditLbp:noop,setErrorMessage:e=>errors.push(e),reconData:null,console};
 vm.runInNewContext(ts.transpileModule('result='+fn.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,ctx);
 await ctx.result(89500);assert.deepEqual(errors,[]);assert.equal(Number(sales),8*89500);
});
test('loadShiftPaymentOrders isolates NÉO and OVRLOAD orders on the same terminal',async()=>{
 const rows=[
  {id:5342,status:'completed',restaurant_id:'r',branch_id:'b',terminal_id:'FLOW-TERM-01',concept_id:'00000000-0000-0000-0000-000000000001',created_at:'2026-11-30T11:36:00Z',completed_at:'2026-11-30T12:37:00Z',total_amount:39,payment_method:'Cash'},
  {id:5344,status:'completed',restaurant_id:'r',branch_id:'b',terminal_id:'FLOW-TERM-01',concept_id:'00000000-0000-0000-0000-000000000002',created_at:'2026-11-30T11:55:00Z',completed_at:'2026-11-30T11:55:00Z',total_amount:23.47,payment_method:'Cash USD'},
  {id:5346,status:'completed',restaurant_id:'r',branch_id:'b',terminal_id:'FLOW-TERM-01',concept_id:null,created_at:'2026-11-30T12:18:00Z',completed_at:'2026-11-30T12:18:00Z',total_amount:11,payment_method:'Cash USD'}
 ];
 function from(table){let data=table==='pos_orders'?[...rows]:[];const q={select:()=>q,not:()=>q,order:()=>q,range:(a,b)=>{data=data.slice(a,b+1);return q;},eq:(k,v)=>{data=data.filter(r=>r[k]===v);return q;},in:(k,v)=>{data=data.filter(r=>v.includes(r[k]));return q;},gte:(k,v)=>{data=data.filter(r=>r[k]>=v);return q;},lte:(k,v)=>{data=data.filter(r=>r[k]<=v);return q;},lt:(k,v)=>{data=data.filter(r=>r[k]<v);return q;},then:resolve=>resolve({data,error:null})};return q;}
 const paymentExports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,'src/pos/services/shiftPaymentOrders.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:paymentExports,require:()=>({supabase:{from}}),Date});
 const neo=await paymentExports.loadShiftPaymentOrders({restaurantId:'r',branchIds:['b'],terminalIds:['FLOW-TERM-01'],conceptId:'00000000-0000-0000-0000-000000000001',startTime:'2026-11-30T05:17:50Z',endTime:'2026-11-30T14:00:00Z'});
 assert.deepEqual(Array.from(neo,o=>o.id),[5342,5346]);
 const ovr=await paymentExports.loadShiftPaymentOrders({restaurantId:'r',branchIds:['b'],terminalIds:['FLOW-TERM-01'],conceptId:'00000000-0000-0000-0000-000000000002',startTime:'2026-11-30T11:52:55Z',endTime:'2026-11-30T14:00:00Z'});
 assert.deepEqual(Array.from(ovr,o=>o.id),[5344]);
});
test('calculateShiftReconciliation uses total_amount for netSales when subtotal_amount exceeds total_amount with 0 discount_amount',async()=>{
 const orders=[
  {id:5350,status:'completed',subtotal_amount:12,discount_amount:0,total_amount:0,payment_method:'Cash',exchange_rate:90000},
  {id:5351,status:'completed',subtotal_amount:335.57,discount_amount:0,total_amount:335.57,payment_method:'Cash USD',exchange_rate:90000}
 ];
 const noopChain={select:()=>noopChain,eq:()=>noopChain,in:()=>noopChain,lt:()=>noopChain,or:()=>noopChain,limit:()=>noopChain,then:r=>r({data:[],error:null})};
 const reconExports={};
 const reconCode=ts.transpileModule(fs.readFileSync(path.join(root,'src/pos/services/shiftReconciliationService.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(reconCode,{
  exports:reconExports,
  require:id=>{
   if(id.includes('supabase'))return{supabase:{from:()=>noopChain},getGlobalRestaurantId:()=>'r'};
   return{};
  },
  console,Date
 });
 const res=await reconExports.calculateShiftReconciliation({
  locationKey:'badaro',branchId:'b',restaurantId:'r',startTime:'2026-11-30T14:20:07Z',endTime:'2026-11-30T21:00:00Z',
  openingUsd:0,openingLbp:0,preloadedOrders:orders
 });
 assert.equal(res.success,true);
 assert.equal(res.summary.netSales,335.57);
 assert.equal(res.summary.grossSales,347.57);
 assert.equal(res.summary.totalDiscounts,12);
 assert.equal(res.summary.discountedOrdersCount,1);
});
test('Toters and NokNok orders are tracked separately and deducted from expected drawer cash',async()=>{
 const orders=[
  {id:6001,status:'completed',order_source:'POS',payment_method:'Cash USD',subtotal_amount:55,discount_amount:5,total_amount:50,exchange_rate:90000},
  {id:6002,status:'completed',order_source:'Toters',payment_method:'Cash USD',subtotal_amount:40,discount_amount:6,total_amount:34,exchange_rate:90000},
  {id:6003,status:'completed',order_source:'NokNok',payment_method:'NokNok',subtotal_amount:30,discount_amount:4.5,total_amount:25.5,exchange_rate:90000}
 ];
 const noopChain={select:()=>noopChain,eq:()=>noopChain,in:()=>noopChain,lt:()=>noopChain,or:()=>noopChain,limit:()=>noopChain,then:r=>r({data:[],error:null})};
 const reconExports={};
 const reconCode=ts.transpileModule(fs.readFileSync(path.join(root,'src/pos/services/shiftReconciliationService.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(reconCode,{
  exports:reconExports,
  require:id=>{
   if(id.includes('supabase'))return{supabase:{from:()=>noopChain},getGlobalRestaurantId:()=>'r'};
   return{};
  },
  console,Date
 });
 const res=await reconExports.calculateShiftReconciliation({
  locationKey:'badaro',branchId:'b',restaurantId:'r',startTime:'2026-11-30T08:00:00Z',endTime:'2026-11-30T16:00:00Z',
  openingUsd:100,openingLbp:0,preloadedOrders:orders
 });
 assert.equal(res.success,true);
 assert.equal(res.summary.netSales,109.5);
 assert.equal(res.summary.totalDiscounts,15.5);
 assert.equal(res.summary.aggregatorDiscounts,10.5);
 assert.equal(res.summary.otherDiscounts,5);
 assert.equal(res.summary.tenders.cash_usd,50);
 assert.equal(res.summary.tenders.toters_usd,34);
 assert.equal(res.summary.tenders.toters_orders,1);
 assert.equal(res.summary.tenders.noknok_usd,25.5);
 assert.equal(res.summary.tenders.noknok_orders,1);
 assert.equal(res.summary.expectedCashUsd,150);

 const source=fs.readFileSync(path.join(root,'src/pos/components/CloseShiftModal.tsx'),'utf8');
 const ast=ts.createSourceFile('modal.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let fn;
 function visit(n){if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='checkOpenEntitiesAndSales')fn=n.initializer;ts.forEachChild(n,visit);}visit(ast);assert(fn);
 const state={sales:0,onCredit:0,toters:0,totersOrders:0,noknok:0,noknokOrders:0};
 const noop=()=>{};
 const ctx={result:null,loadShiftPaymentOrders:async()=>orders,isScheduledCarryover:()=>false,overdueHandoverCutoff:()=>null,shift:{branch_id:'uuid',restaurant_id:'r',terminal_id:'drawer'},branchId:'uuid',externalBranchId:'2',terminalId:'term',supabase:{from:()=>noopChain},getDrawerTerminalAliases:async()=>['drawer'],loadShiftReportingPeriod:async()=>({startTime:'2026-11-30T08:00:00Z',endTime:'2026-11-30T16:00:00Z'}),setCheckingEntities:noop,setOpenTables:noop,setOpenOrders:noop,setSalesLbp:v=>state.sales=Number(v),setOnCreditLbp:v=>state.onCredit=Number(v),setTotersUsd:v=>state.toters=Number(v),setTotersOrders:v=>state.totersOrders=v,setNoknokUsd:v=>state.noknok=Number(v),setNoknokOrders:v=>state.noknokOrders=v,setErrorMessage:e=>{throw new Error(e);},reconData:null,console};
 vm.runInNewContext(ts.transpileModule('result='+fn.getText(ast),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,ctx);
 await ctx.result(90000,orders);
 assert.equal(state.sales,Math.round(109.5*90000));
 assert.equal(state.toters,34);
 assert.equal(state.totersOrders,1);
 assert.equal(state.noknok,25.5);
 assert.equal(state.noknokOrders,1);
 assert.equal(state.onCredit,0);
});
test('getDailyBranchControlSummary isolates shifts by concept and separates Toters+NokNok discounts from other discounts',async()=>{
 const NEO='00000000-0000-0000-0000-000000000001';
 const OVR='00000000-0000-0000-0000-000000000002';
 const shifts=[
  {id:'s-neo',date:'2026-12-01',branch:'Badaro',branch_id:'9c214659-9cc7-4f33-b115-cbbb8a823a94',concept_id:NEO,shift:'AM',kpi_summary:{netSales:400,ordersCount:20,totalDiscounts:2.71,aggregatorDiscounts:0,otherDiscounts:2.71,totalRefunds:0,voidTotal:0},tender_summary:{cash_usd:400}},
  {id:'s-ovr',date:'2026-12-01',branch:'Badaro',branch_id:'9c214659-9cc7-4f33-b115-cbbb8a823a94',concept_id:OVR,shift:'ALL DAY',kpi_summary:null,tender_summary:null}
 ];
 const ovrOrders=[
  {id:7001,order_source:'Toters',payment_method:'Toters',subtotal_amount:306.33,discount_amount:84.24,total_amount:222.09,delivery_fee:0},
  {id:7002,order_source:'NokNok',payment_method:'NokNok',subtotal_amount:30,discount_amount:4.5,total_amount:25.5,delivery_fee:0},
  {id:7003,order_source:'WhatsApp',payment_method:'Cash USD',subtotal_amount:20,discount_amount:3,total_amount:17,delivery_fee:0}
 ];
 function makeChain(rows){
  let data=[...rows];
  const q={
   select:()=>q,ilike:()=>q,order:()=>q,or:()=>q,
   eq:(k,v)=>{if(k==='concept_id')data=data.filter(r=>r[k]===v);return q;},
   then:r=>r({data,error:null})
  };
  return q;
 }
 const reconExports={};
 const reconCode=ts.transpileModule(fs.readFileSync(path.join(root,'src/pos/services/shiftReconciliationService.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(reconCode,{
  exports:reconExports,
  require:id=>{
   if(id.includes('supabase'))return{supabase:{from:()=>makeChain(shifts)},getGlobalRestaurantId:()=>'r'};
   if(id.includes('shiftCashBridge'))return{getDrawerTerminalAliases:async()=>['BADARO-DRAWER-01']};
   if(id.includes('shiftReportingPeriod'))return{loadShiftReportingPeriod:async()=>({startTime:'2026-12-01T05:00:00Z',endTime:'2026-12-01T23:00:00Z'})};
   if(id.includes('shiftPaymentOrders'))return{loadShiftPaymentOrders:async({conceptId})=>conceptId===OVR?ovrOrders:[]};
   return{};
  },
  console,Date,Intl
 });
 const neoRes=await reconExports.getDailyBranchControlSummary('Badaro','2026-12-01',NEO);
 assert.equal(neoRes.shifts.length,1);
 assert.equal(neoRes.summary.totalSalesUsd,400);
 assert.equal(neoRes.summary.aggregatorDiscounts,0);
 assert.equal(neoRes.summary.otherDiscounts,2.71);
 assert.equal(neoRes.summary.tenderTotals.toters_usd,0);

 const ovrRes=await reconExports.getDailyBranchControlSummary('Badaro','2026-12-01',OVR);
 assert.equal(ovrRes.shifts.length,1);
 assert.equal(ovrRes.summary.totalSalesUsd,264.59);
 assert.equal(ovrRes.summary.aggregatorDiscounts,88.74);
 assert.equal(ovrRes.summary.otherDiscounts,3);
 assert.equal(ovrRes.summary.tenderTotals.toters_usd,222.09);
 assert.equal(ovrRes.summary.tenderTotals.noknok_usd,25.5);
});
