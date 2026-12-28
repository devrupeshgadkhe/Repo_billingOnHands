import { test, expect } from "@playwright/test";

const tenantId="11111111-1111-4111-8111-111111111111";
const shopId="22222222-2222-4222-8222-222222222222";
const jobId="33333333-3333-4333-8333-333333333333";
const customerId="44444444-4444-4444-8444-444444444444";
const partId="55555555-5555-4555-8555-555555555555";
const invoiceId="66666666-6666-4666-8666-666666666666";
const godownId="77777777-7777-4777-8777-777777777777";
const claimId="88888888-8888-4888-8888-888888888888";

test("creates a flexible service job, posts its GST invoice and manages warranty",async({page})=>{
 let job:any=null,invoiceLinked=false,claim:any=null,invoiceRemaining="210.00";
 const lines=[{id:"line-1",lineType:"part",itemId:partId,description:"Replacement Display",quantity:"2",unit:"pcs",unitPrice:"100.00",lineTotal:"200.00"}];
 await page.route("**/api/auth/csrf",route=>route.fulfill({json:{csrfToken:"service-e2e-csrf"}}));
 await page.route("**/api/context/tenants",route=>route.fulfill({json:{tenants:[{tenant_id:tenantId,tenant_name:"Service E2E",tenant_slug:"service-e2e",tenant_role:"owner"}]}}));
 await page.route("**/api/context/tenants/"+tenantId+"/shops",route=>route.fulfill({json:{shops:[{shop_id:shopId,shop_name:"Service E2E Shop",shop_code:"SC-E2E",business_type:"service_center",operation_mode:"retail",currency_code:"INR",shop_role:"shop_owner"}]}}));
 await page.route("**/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/**",async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  if(path.endsWith("/sync/status")&&method==="GET")return route.fulfill({json:{clientId:"BOH-SERVICE-E2E",tenantId,shopId,planTier:"remote",cloudSyncEnabled:true,subscriptionStatus:"active",eligibleForCloudSync:true,migrationStatus:"completed",expiresAt:null,initialMigratedAt:"2026-12-24T00:00:00.000Z",latestSeq:12,lastBootstrapAt:"2026-12-24T00:00:00.000Z"}});
  if(path.endsWith("/items")&&method==="GET")return route.fulfill({json:{items:[{id:partId,name:"Replacement Display",baseUnit:"pcs",salePrice:"100.00",gstRate:"5.000",trackStock:true}]}});
  if(path.endsWith("/parties")&&method==="GET")return route.fulfill({json:{items:[{id:customerId,name:"Test Customer",partyType:"customer"}],total:1}});
  if(path.endsWith("/godowns")&&method==="GET")return route.fulfill({json:{items:[{id:godownId,name:"Main Store"}]}});
  if(path.endsWith("/service/jobs")&&method==="GET")return route.fulfill({json:{items:job?[{...job,lines,invoice_id:invoiceLinked?invoiceId:null,invoice_number_snapshot:invoiceLinked?"SC-INV-E2E-1":""}]:[]}});
  if(path.endsWith("/service/jobs")&&method==="POST"){
   const body=route.request().postDataJSON();job={id:jobId,job_number:body.jobNumber,customer_party_id:body.customerPartyId,customer_name_snapshot:body.customerName,customer_phone_snapshot:body.customerPhone,service_category:body.serviceCategory,asset_type:body.assetType,asset_brand:body.assetBrand,asset_model:body.assetModel,asset_identifier:body.assetIdentifier,complaint:body.complaint,technician_name:body.technicianName,status:"received",estimate_amount:"200.00",final_amount:"0.00",advance_amount:"0.00",warranty_days:30,warranty_terms:"30 day warranty",lines};return route.fulfill({status:201,json:{job}});
  }
  if(path.endsWith("/service/jobs/"+jobId)&&method==="PATCH"){job={...job,diagnosis:route.request().postDataJSON().diagnosis,work_performed:route.request().postDataJSON().workPerformed,technician_name:route.request().postDataJSON().technicianName,warranty_days:route.request().postDataJSON().warrantyDays};return route.fulfill({json:{job}});}
  if(path.endsWith("/invoices")&&method==="GET")return route.fulfill({json:{items:invoiceLinked?[{id:invoiceId,invoice_number:"SC-INV-E2E-1",remaining_amount:invoiceRemaining,status:invoiceRemaining==="0.00"?"paid":"posted"}]:[]}});
  if(path.endsWith("/invoices")&&method==="POST")return route.fulfill({status:201,json:{invoice:{id:invoiceId,invoiceNumber:route.request().postDataJSON().invoiceNumber,totalAmount:"210.00",remainingAmount:"210.00"}}});
  if(path.endsWith("/invoices/"+invoiceId+"/payments")&&method==="POST"){invoiceRemaining="0.00";return route.fulfill({status:201,json:{payment:{remainingAmount:"0.00",status:"paid"}}});}
  if(path.endsWith("/service/jobs/"+jobId+"/invoice")&&method==="POST"){invoiceLinked=true;return route.fulfill({json:{job:{...job,invoice_id:invoiceId},invoice:{id:invoiceId,invoiceNumber:"SC-INV-E2E-1",status:"posted"}}});}
  if(path.endsWith("/service/jobs/"+jobId+"/warranty-claims")&&method==="GET")return route.fulfill({json:{items:claim?[claim]:[]}});
  if(path.endsWith("/service/jobs/"+jobId+"/warranty-claims")&&method==="POST"){claim={id:claimId,claim_number:route.request().postDataJSON().claimNumber,issue_description:route.request().postDataJSON().issueDescription,status:"received",resolution_notes:""};return route.fulfill({status:201,json:{claim}});}
  if(path.endsWith("/service/warranty-claims/"+claimId)&&method==="PATCH"){claim={...claim,...route.request().postDataJSON()};return route.fulfill({json:{claim}});}
  return route.fulfill({status:200,json:{items:[]}});
 });
 await page.goto("/cloud.html");
 await expect(page.getByRole("heading",{name:"Service E2E Shop"})).toBeVisible();
 await expect(page.getByText("Cloud Sync · Remote sync eligible")).toBeVisible();
 await expect(page.getByText(/Latest change sequence: 12/)).toBeVisible();
 await expect(page.getByRole("navigation").getByRole("button",{name:"Job Cards & Repairs"})).toBeVisible();
 await page.getByRole("navigation").getByRole("button",{name:"Job Cards & Repairs"}).click();
 await page.getByRole("button",{name:/New job card/}).click();
 await page.getByLabel("Job card number").fill("SC-E2E-001");
 await page.getByLabel("Customer name").fill("Test Customer");
 await page.getByLabel("Customer party").selectOption(customerId);
 await page.getByLabel("Service category").fill("Mobile Repair");
 await page.getByLabel("Asset / vehicle type").fill("Mobile Phone");
 await page.getByLabel("Customer complaint").fill("Screen damaged");
 await page.locator("select").filter({ has: page.locator('option[value="part"]') }).selectOption("part");
 await page.getByLabel("Catalogue item").selectOption(partId);
 await page.getByRole("button",{name:"Create job card"}).click();
 await expect(page.getByText("SC-E2E-001")).toBeVisible();
 await page.getByRole("button",{name:"Update work"}).click();
 await page.getByLabel("Diagnosis / inspection").fill("Display assembly fault confirmed");
 await page.getByLabel("Work performed").fill("Display replaced and tested");
 await page.getByRole("button",{name:"Save work details"}).click();
 await expect(page.getByText("Inspection and repair details updated.")).toBeVisible();
 await page.getByRole("button",{name:"Bill",exact:true}).click();
 await page.getByLabel("Stock location").selectOption(godownId);
 await page.getByRole("button",{name:"Post GST invoice"}).click();
 await expect(page.getByText(/Invoice .* posted/)).toBeVisible();
 await page.getByRole("button",{name:"Payment"}).click();
 await page.getByRole("button",{name:"Post payment"}).click();
 await expect(page.getByText(/Payment posted/)).toBeVisible();
 await page.getByRole("button",{name:/Warranty/}).click();
 await page.getByLabel("Claim number").fill("WC-E2E-001");
 await page.getByLabel("Issue description").fill("Screen flickering");
 await page.getByRole("button",{name:"Register warranty claim"}).click();
 await expect(page.getByText("WC-E2E-001")).toBeVisible();
 expect(invoiceLinked).toBeTruthy();
});
