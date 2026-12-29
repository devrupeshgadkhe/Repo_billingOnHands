import {test,expect} from "@playwright/test";
const tenantId="11111111-1111-4111-8111-111111111111",shopId="22222222-2222-4222-8222-222222222222",itemId="33333333-3333-4333-8333-333333333333",mainId="44444444-4444-4444-8444-444444444444",secondaryId="55555555-5555-4555-8555-555555555555";
test("general Offline menu is represented in Cloud and Godown/Profile workflows work",async({page})=>{
 const godowns=[{id:mainId,name:"Main Store",is_default:true}],stock:any[]=[{item_id:itemId,name:"Test Product",godown_id:mainId,godown_name:"Main Store",quantity:"10.000"}],movements:any[]=[],barcodes:any[]=[],batches:any[]=[];
 let profile:any={legalName:"E2E Legal",displayName:"E2E Shop",gstin:"27ABCDE1234F1Z5",address:"Main Road",city:"Pune",state:"Maharashtra",pincode:"411001",phone:"9876543210",email:"e2e@example.test",signatureText:"Authorized Signatory"};let profilePatch:any=null;
 await page.route("**/api/auth/csrf",r=>r.fulfill({json:{csrfToken:"menu-parity-csrf"}}));
 await page.route("**/api/context/tenants",r=>r.fulfill({json:{tenants:[{tenant_id:tenantId,tenant_name:"Menu E2E",tenant_slug:"menu-e2e",tenant_role:"owner"}]}}));
 await page.route("**/api/context/tenants/"+tenantId+"/shops",r=>r.fulfill({json:{shops:[{shop_id:shopId,shop_name:"Menu E2E Shop",shop_code:"MENU-E2E",business_type:"general",operation_mode:"retail",currency_code:"INR",shop_role:"shop_owner"}]}}));
 await page.route("**/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/**",async route=>{
  const u=new URL(route.request().url()),p=u.pathname,m=route.request().method();
  if(p.endsWith("/sync/status"))return route.fulfill({json:{clientId:"MENU-E2E",tenantId,shopId,planTier:"remote",cloudSyncEnabled:true,subscriptionStatus:"active",eligibleForCloudSync:true,migrationStatus:"completed",expiresAt:null,initialMigratedAt:null,latestSeq:0,lastBootstrapAt:null}});
  if(p.endsWith("/reports/summary"))return route.fulfill({json:{outstanding:[],stockValuation:[],profitAndLoss:{salesRevenue:"0",purchaseAmount:"0",costOfGoodsSold:"0",grossProfit:"0",otherIncome:"0",expenses:"0",netProfit:"0"}}});
  if(p.endsWith("/items"))return route.fulfill({json:{items:[{id:itemId,name:"Test Product",sku:"E2E-ITEM",hsn:"1234",category:"General",baseUnit:"pcs",purchasePrice:"5.00",salePrice:"10.00",gstRate:"5.000",minStockAlert:"2",trackStock:true}]}});
  if(p.endsWith("/barcodes")&&m==="GET")return route.fulfill({json:{items:barcodes}});
  if(p.endsWith("/barcodes")&&m==="POST"){const b=route.request().postDataJSON();barcodes.push({id:"barcode-e2e",barcode:b.barcode,barcode_type:b.barcodeType,label:b.label,is_primary:barcodes.length===0});return route.fulfill({status:201,json:{barcode:barcodes[barcodes.length-1]}});}
  if(p.endsWith("/batches")&&m==="GET")return route.fulfill({json:{items:batches}});
  if(p.endsWith("/batches")&&m==="POST"){const b=route.request().postDataJSON();batches.push({id:"batch-e2e",batch_number:b.batchNumber,manufacture_date:b.manufactureDate||null,expiry_date:b.expiryDate||null,purchase_price:b.purchasePrice||null,sale_price:b.salePrice||null,mrp:b.mrp||null});return route.fulfill({status:201,json:{batch:batches[batches.length-1]}});}
  if(p.endsWith("/stock/movements"))return route.fulfill({json:{items:movements}});
  if(p.endsWith("/stock")&&m==="GET")return route.fulfill({json:{items:stock}});
  if(p.endsWith("/godowns")&&m==="GET")return route.fulfill({json:{items:godowns}});
  if(p.endsWith("/godowns")&&m==="POST"){const b=route.request().postDataJSON();godowns.push({id:secondaryId,name:b.name,is_default:false});return route.fulfill({status:201,json:{godown:godowns[1]}});}
  if(p.endsWith("/stock/transfers")&&m==="POST"){const b=route.request().postDataJSON(),src=stock.find(x=>x.item_id===b.itemId&&x.godown_id===b.fromGodownId);if(!src||Number(src.quantity)<Number(b.quantity))return route.fulfill({status:409,json:{error:"Insufficient stock"}});src.quantity=String(Number(src.quantity)-Number(b.quantity));stock.push({item_id:itemId,name:"Test Product",godown_id:b.toGodownId,godown_name:"Secondary Store",quantity:b.quantity});movements.push({id:"move-out",item_id:itemId,item_name:"Test Product",godown_id:b.fromGodownId,godown_name:"Main Store",movement_type:"transfer_out",quantity_delta:"-"+b.quantity,unit:"pcs",occurred_at:"2026-12-28T12:00:00Z",reason:b.reason});return route.fulfill({status:201,json:{transferId:"transfer-e2e"}});}
  if(p.endsWith("/profile")&&m==="GET")return route.fulfill({json:{profile:{...profile,...(profilePatch||{})}}});
  if(p.endsWith("/profile")&&m==="PATCH"){const body=route.request().postDataJSON()||{};profilePatch={...(body.profile||body)};return route.fulfill({json:{profile:{...profile,...profilePatch}}});}
  if(p.endsWith("/invoices"))return route.fulfill({json:{items:[]}});
  if(p.endsWith("/transactions"))return route.fulfill({json:{items:[]}});
  return route.fulfill({status:404,json:{error:"Unexpected request "+m+" "+p}});
 });
 await page.goto("/cloud.html");await expect(page.getByRole("heading",{name:"Menu E2E Shop"})).toBeVisible();const nav=page.getByRole("navigation");
 for(const label of ["Dashboard","Items & Stock","Parties","Godowns & Stock","Sales & POS","Income & Expenses","Purchases","Reports & GST","User Access","Settings","Quotations","Delivery Challans","Offers & Schemes"])await expect(nav.getByRole("button",{name:label,exact:true})).toBeVisible();
 await nav.getByRole("button",{name:"Items & Stock"}).click();await expect(page.getByRole("heading",{name:"Product / Menu Master"})).toBeVisible();await page.getByRole("button",{name:"Details"}).click();await expect(page.getByRole("heading",{name:"Test Product"})).toBeVisible();
 await page.getByLabel("Barcode",{exact:true}).fill("8901234567890");await page.getByLabel("Barcode type").selectOption("manufacturer");await page.getByLabel("Label").fill("Retail pack");await page.getByRole("button",{name:"Add barcode"}).click();await expect(page.getByText("8901234567890")).toBeVisible();
 await page.getByLabel("Batch number").fill("BATCH-2026-01");await page.getByLabel("Expiry date").fill("2027-12-31");await page.getByRole("button",{name:"Add batch"}).click();await expect(page.getByText("BATCH-2026-01")).toBeVisible();
 await nav.getByRole("button",{name:"Godowns & Stock"}).click();await expect(page.getByRole("heading",{name:"Godowns & Stock Transfers"})).toBeVisible();
 await page.getByLabel("New godown name").fill("Secondary Store");await page.getByRole("button",{name:"Add godown"}).click();await expect(page.getByRole("cell",{name:"Secondary Store"})).toBeVisible();
 await page.getByRole("button",{name:"Stock Transfer"}).click();await page.getByLabel("To godown").selectOption(secondaryId);await page.getByLabel("Quantity").fill("3");await page.getByLabel("Reason").fill("Move replenishment stock");await page.getByRole("button",{name:"Confirm stock transfer"}).click();await expect(page.getByText(/Stock transferred successfully/)).toBeVisible();
 await nav.getByRole("button",{name:"Settings"}).click();await expect(page.getByRole("heading",{name:"Business Settings"})).toBeVisible();await expect(page.getByLabel("Display / trade name")).toHaveValue("E2E Shop");await page.getByLabel("Display / trade name").fill("Updated Cloud Shop");await page.getByRole("button",{name:"Save business profile"}).click();await expect(page.getByText("Business profile saved successfully.")).toBeVisible();expect(profilePatch?.displayName).toBe("Updated Cloud Shop");await expect(page.getByLabel("Display / trade name")).toHaveValue("Updated Cloud Shop");await page.getByRole("button",{name:"Refresh"}).click();await expect(page.getByLabel("Display / trade name")).toHaveValue("Updated Cloud Shop");
});


test("Sales and Purchases are separate Cloud workspaces matching Offline navigation",async({page})=>{
 await page.route("**/api/auth/csrf",r=>r.fulfill({json:{csrfToken:"split-workspace-csrf"}}));
 await page.route("**/api/context/tenants",r=>r.fulfill({json:{tenants:[{tenant_id:tenantId,tenant_name:"Split E2E",tenant_slug:"split-e2e",tenant_role:"owner"}]}}));
 await page.route("**/api/context/tenants/"+tenantId+"/shops",r=>r.fulfill({json:{shops:[{shop_id:shopId,shop_name:"Split E2E Shop",shop_code:"SPLIT-E2E",business_type:"general",operation_mode:"retail",currency_code:"INR",shop_role:"shop_owner"}]}}));
 await page.route("**/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/**",async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  if(p.endsWith("/sync/status"))return route.fulfill({json:{clientId:"SPLIT-E2E",tenantId,shopId,planTier:"remote",cloudSyncEnabled:true,subscriptionStatus:"active",eligibleForCloudSync:true,migrationStatus:"completed",expiresAt:null,initialMigratedAt:null,latestSeq:0,lastBootstrapAt:null}});
  if(p.endsWith("/items")||p.endsWith("/parties")||p.endsWith("/godowns")||p.endsWith("/invoices"))return route.fulfill({json:{items:[]}});
  if(p.endsWith("/invoices/scan-status"))return route.fulfill({json:{available:false}});
  return route.fulfill({status:404,json:{error:"Unexpected request "+p}});
 });
 await page.goto("/cloud.html");
 const nav=page.getByRole("navigation");
 await nav.getByRole("button",{name:"Sales & POS"}).click();
 await expect(page.getByRole("heading",{name:"Sales Invoices",exact:true})).toBeVisible();
 await expect(page.getByLabel("Document type")).toHaveCount(0);
 await nav.getByRole("button",{name:"Purchases"}).click();
 await expect(page.getByRole("heading",{name:"Purchase Invoices",exact:true})).toBeVisible();
 await expect(page.getByLabel("Document type")).toHaveCount(0);
 await expect(page.getByText("Create and manage supplier purchases, payments, GST and stock-in movements.")).toBeVisible();
});
