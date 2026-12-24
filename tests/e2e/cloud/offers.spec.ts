import {test,expect} from "@playwright/test";
const tenantId="11111111-1111-4111-8111-111111111111",shopId="22222222-2222-4222-8222-222222222222";
test("manages tenant-scoped cloud promotional schemes",async({page})=>{
 const offers:any[]=[];
 await page.route("**/api/auth/csrf",r=>r.fulfill({json:{csrfToken:"offers-e2e-csrf"}}));
 await page.route("**/api/context/tenants",r=>r.fulfill({json:{tenants:[{tenant_id:tenantId,tenant_name:"Offers E2E",tenant_slug:"offers-e2e",tenant_role:"owner"}]}}));
 await page.route("**/api/context/tenants/"+tenantId+"/shops",r=>r.fulfill({json:{shops:[{shop_id:shopId,shop_name:"Offers E2E Shop",shop_code:"OFF-E2E",business_type:"general",operation_mode:"retail",currency_code:"INR",shop_role:"shop_owner"}]}}));
 await page.route("**/api/v2/tenants/"+tenantId+"/shops/"+shopId+"/**",async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  if(path.endsWith("/offers")&&method==="GET")return route.fulfill({json:{items:offers}});
  if(path.endsWith("/offers")&&method==="POST"){const b=route.request().postDataJSON();const o={id:"44444444-4444-4444-8444-444444444444",...b};offers.unshift(o);return route.fulfill({status:201,json:{offer:o}});}
  if(path.endsWith("/offers/44444444-4444-4444-8444-444444444444/status")&&method==="PATCH"){offers[0].isActive=route.request().postDataJSON().isActive;return route.fulfill({json:{id:offers[0].id,isActive:offers[0].isActive}});}
  if(path.endsWith("/offers/44444444-4444-4444-8444-444444444444")&&method==="PUT"){Object.assign(offers[0],route.request().postDataJSON());return route.fulfill({json:{offer:offers[0]}});}
  return route.fulfill({status:404,json:{error:"Unexpected offers request: "+method+" "+path}});
 });
 await page.goto("/cloud.html");
 await expect(page.getByRole("heading",{name:"Offers E2E Shop"})).toBeVisible();
 await page.getByRole("navigation").getByRole("button",{name:"Promotional Offers"}).click();
 await page.getByRole("button",{name:"New Scheme"}).click();
 await page.getByLabel("Scheme title").fill("Winter 10 percent");
 await page.getByLabel("Discount %").fill("10");
 await page.getByRole("button",{name:"Save scheme"}).click();
 await expect(page.getByText("Promotion scheme created.")).toBeVisible();
 await expect(page.getByText("Winter 10 percent")).toBeVisible();
 await page.getByRole("button",{name:"Deactivate"}).click();
 await expect(page.getByText("Inactive")).toBeVisible();
 await page.getByRole("button",{name:"Edit"}).click();
 await page.getByLabel("Scheme title").fill("Winter 15 percent");
 await page.getByLabel("Discount %").fill("15");
 await page.getByRole("button",{name:"Update scheme"}).click();
 await expect(page.getByText("Promotion scheme updated.")).toBeVisible();
 await expect(page.getByText("Winter 15 percent")).toBeVisible();
});
