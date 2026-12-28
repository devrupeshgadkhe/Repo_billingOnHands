import { test, expect } from "@playwright/test";

const tenantId = "11111111-1111-4111-8111-111111111111";
const shopId = "22222222-2222-4222-8222-222222222222";
const productId = "33333333-3333-4333-8333-333333333333";
const invoiceId = "44444444-4444-4444-8444-444444444444";
const invoiceLineId = "55555555-5555-4555-8555-555555555555";

async function mockCloudApi(page: import("@playwright/test").Page) {
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "e2e-csrf-token" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "E2E Organization", tenant_slug: "e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: shopId, shop_name: "E2E Wine Shop", shop_code: "E2E-WINE", business_type: "wine_shop", operation_mode: "both", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  const state: { postedPurchase: any; postedPurchaseReturn: any; postedCounterSale: any; postedCounterReturn: any; postedClosing: any } = { postedPurchase: null, postedPurchaseReturn: null, postedCounterSale: null, postedCounterReturn: null, postedClosing: null };
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + shopId + "/**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (path.endsWith("/munimji/command") && method === "POST") {
      const body = route.request().postDataJSON();
      if (/reports|रिपोर्ट/i.test(String(body.text))) {
        return route.fulfill({ json: {
          intent: "NAVIGATE", userTranscript: body.text, replyText: "Reports विभाग उघडत आहे.",
          displayCards: [], actionPayload: { action: "NAVIGATE", targetTab: "reports" }
        } });
      }
      return route.fulfill({ json: {
        intent: "STOCK_QUERY",
        userTranscript: body.text,
        replyText: "Reserve Whisky चे 12 बाटल्या उपलब्ध आहेत.",
        displayCards: [{ type: "stock_alert", title: "उपलब्ध साठा", data: { product: "Reserve Whisky", stock: "12.000 BTL" } }],
        actionPayload: null
      } });
    }
    if (path.endsWith("/liquor/products/" + productId) && route.request().method() === "PATCH") return route.fulfill({ status: 200, json: { product: { id: productId, name: "Reserve Whisky", brand: "Test Brand", volumeMl: 750, bottlesPerCase: 12, salePrice: "700.00" } } });
    if (path.endsWith("/liquor/products")) {
      return route.fulfill({ json: { items: [{ id: productId, name: "Reserve Whisky", brand: "Test Brand", product_category: "liquor", volume_ml: 750, bottles_per_case: 12, purchase_price: "500.00", sale_price: "660.00", sku: "E2E-750" }] } });
    }
    if (path.endsWith("/liquor/rate-cards")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/liquor/purchase-tax-rules")) return route.fulfill({ json: { rules: [{ id: "gst-5", name: "GST 5%", kind: "gst", ratePercent: 5, productTypes: ["liquor"], appliesTo: ["purchase"], effectiveFrom: "2026-01-01", enabled: true, priceInclusive: false, collectFromBuyer: true }] } });
    if (path.endsWith("/godowns")) return route.fulfill({ json: { items: [{ id: "66666666-6666-4666-8666-666666666666", name: "Main Store", is_default: true }] } });
    if (path.endsWith("/parties")) return route.fulfill({ json: { items: [{ id: "77777777-7777-4777-8777-777777777777", name: "E2E Customer", partyType: "customer" }, { id: "99999999-9999-4999-8999-999999999998", name: "E2E Supplier", partyType: "supplier" }] } });
    if (path.endsWith("/stock")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/stock/movements")) return route.fulfill({ json: { items: [] } });
    if (path.endsWith("/settings/loyalty") && method === "GET") return route.fulfill({ json: { config: { enabled: true, pointsPer100Rupees: 1, redemptionRate: 1, minPointsToRedeem: 10, maxRedemptionPercentage: 50, expiryDays: 365 } } });
    if (path.endsWith("/liquor/counter-sales") && method === "POST") {
      state.postedCounterSale = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { sale: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", saleNumber: "E2E-COUNTER-001", grandTotal: "105.00", cashTotal: "0.00", upiTotal: "105.00", cardTotal: "0.00", status: "posted" } } });
    }
    if (path.endsWith("/liquor/closings") && method === "POST") {
      state.postedClosing = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { closing: { id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", businessDate: state.postedClosing.businessDate, shiftName: state.postedClosing.shiftName, status: "finalized", calculatedClosingValue: "5500.00", physicalClosingValue: "5500.00", varianceValue: "0.00", cashTotal: "0.00", upiTotal: "105.00", cardTotal: "0.00" } } });
    }
    if (path.endsWith("/liquor/reports/summary") && method === "GET") {
      return route.fulfill({ json: {
        purchases: [{ receipt_date: "2026-12-28", grand_total: "1260.00" }],
        counterSales: [{ business_date: "2026-12-28", grand_total: "105.00" }],
        wholesaleSales: [], returns: [{ document_type: "sale_return", total_amount: "105.00" }],
        partySales: [], stock: [{ stock_bottles: "11.000", stock_value: "5500.00" }],
        closings: [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", business_date: "2026-12-28", shift_name: "DAY", status: "finalized", variance_value: "0.00" }],
        taxComponents: [], monthly: [],
        profitAndLoss: { sales_revenue: "0.00", cost_of_goods_sold: "0.00", breakage_expense: "0.00", gross_profit: "0.00", net_after_breakage: "0.00" }
      } });
    }
    if (path.endsWith("/liquor/purchases") && method === "POST") {
      state.postedPurchase = route.request().postDataJSON();
      return route.fulfill({ status: 201, json: { receipt: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", receiptNumber: "E2E-PUR-001", lineTaxTotal: "60.00", embeddedTaxTotal: "0.00", separatelyCollectedTaxTotal: "60.00", lineTcsTotal: "0.00", grandTotal: "1260.00", status: "posted" } } });
    }
    if (path.endsWith("/liquor/return-sources")) {
      const purchaseReturn = url.searchParams.get("returnType") === "purchase_return";
      const items = purchaseReturn ? [{
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", source_type: "purchase_receipt",
        document_number: "E2E-PUR-001", document_date: "2026-12-04", party_name: "E2E Supplier",
        lines: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", item_id: productId, item_name: "Reserve Whisky", quantity: "12.000", returned: "0.000", remaining: "12.000" }]
      }] : [
        {
          id: invoiceId, source_type: "wholesale_invoice", document_number: "E2E-INV-001",
          document_date: "2026-12-04", party_name: "E2E Customer",
          lines: [{ id: invoiceLineId, item_id: productId, item_name: "Reserve Whisky", quantity: "12.000", returned: "0.000", remaining: "12.000" }]
        },
        {
          id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", source_type: "counter_sale",
          document_number: "E2E-COUNTER-001", document_date: "2026-12-04", party_name: "Counter Customer",
          lines: [{ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", item_id: productId, item_name: "Reserve Whisky", quantity: "2.000", returned: "0.000", remaining: "2.000" }]
        }
      ];
      return route.fulfill({ json: { items } });
    }
    if (path.endsWith("/liquor/returns") && method === "POST") {
      const body = route.request().postDataJSON();
      if (body.returnType === "purchase_return") {
        state.postedPurchaseReturn = body;
        return route.fulfill({ status: 201, json: { returnDocument: { id: "88888888-8888-4888-8888-888888888888", returnNumber: "E2E-PR-001", returnType: "purchase_return", totalAmount: "630.00", taxReversed: "30.00", separatelyCollectedTaxReversed: "30.00", status: "posted" } } });
      }
      if (body.originalSourceType === "counter_sale") {
        state.postedCounterReturn = body;
        return route.fulfill({ status: 201, json: { returnDocument: { id: "88888888-8888-4888-8888-888888888888", returnNumber: "E2E-CSR-001", returnType: "sale_return", originalSourceType: "counter_sale", settlementMode: body.settlementMode, totalAmount: "105.00", taxReversed: "5.00", partyId: null, status: "posted" } } });
      }
      return route.fulfill({ status: 201, json: { returnDocument: { id: "88888888-8888-4888-8888-888888888888", returnNumber: "E2E-SR-001", returnType: "sale_return", totalAmount: "660.00", status: "posted" } } });
    }
    return route.fulfill({ status: 404, json: { error: "Unexpected E2E API request: " + path } });
  });
  return state;
}


async function mockGeneralCloudApi(page: import("@playwright/test").Page) {
  const generalShopId = "99999999-9999-4999-8999-999999999999";
  const generalProductId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  let createdItem: any = null;
  let createdParty: any = null;
  let createdInvoice: any = null;
  let createdTransaction: any = null;
  await page.route("**/api/auth/csrf", route => route.fulfill({ json: { csrfToken: "general-e2e-csrf" } }));
  await page.route("**/api/context/tenants", route => route.fulfill({
    json: { tenants: [{ tenant_id: tenantId, tenant_name: "E2E Organization", tenant_slug: "e2e", tenant_role: "owner" }] }
  }));
  await page.route("**/api/context/tenants/" + tenantId + "/shops", route => route.fulfill({
    json: { shops: [{ shop_id: generalShopId, shop_name: "E2E General Store", shop_code: "E2E-GEN", business_type: "general", operation_mode: "both", currency_code: "INR", shop_role: "shop_owner" }] }
  }));
  await page.route("**/api/v2/tenants/" + tenantId + "/shops/" + generalShopId + "/**", async route => {
    const url = new URL(route.request().url()),path=url.pathname,method=route.request().method();
    if(path.endsWith("/items")&&method==="GET")return route.fulfill({json:{items:createdItem?[createdItem]:[],total:createdItem?1:0,page:1,pageSize:50}});
    if(path.endsWith("/items")&&method==="POST"){
      const body=route.request().postDataJSON();
      createdItem={id:generalProductId,name:body.name,sku:body.sku||null,hsn:body.hsn||"",category:body.category||null,brand:body.brand||null,baseUnit:body.baseUnit,purchasePrice:body.purchasePrice,salePrice:body.salePrice,mrp:null,wholesalePrice:null,gstRate:body.gstRate,minStockAlert:body.minStockAlert,trackStock:body.trackStock};
      return route.fulfill({status:201,json:{item:createdItem,barcode:null}});
    }
    if(path.endsWith("/parties")&&method==="GET")return route.fulfill({json:{items:createdParty?[createdParty]:[]}});
    if(path.endsWith("/parties")&&method==="POST"){createdParty={id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",name:"E2E Supplier",partyType:"both",phone:"",email:"",address:"",state:"Maharashtra",gstin:"",creditLimit:null,creditDays:null,isActive:true};return route.fulfill({status:201,json:{party:createdParty}});}
    if(path.endsWith("/parties/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")&&method==="PATCH"){const body=route.request().postDataJSON();createdParty={...createdParty,...body};return route.fulfill({status:200,json:{party:createdParty}});}
    if(path.endsWith("/invoices")&&method==="GET")return route.fulfill({json:{items:createdInvoice?[createdInvoice]:[]}});
    if(path.endsWith("/invoices")&&method==="POST"){const body=route.request().postDataJSON();createdInvoice={id:"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",invoice_number:body.invoiceNumber,document_date:body.invoiceDate,party_name_snapshot:"E2E Supplier",total_amount:"42.00",paid_amount:"32.00",remaining_amount:"10.00",status:"part_paid"};return route.fulfill({status:201,json:{invoice:{invoiceNumber:body.invoiceNumber,totalAmount:"42.00",remainingAmount:"10.00"}}});}
    if(path.endsWith("/payments")&&method==="POST"){if(createdInvoice){createdInvoice.paid_amount="42.00";createdInvoice.remaining_amount="0.00";createdInvoice.status="paid";}return route.fulfill({status:201,json:{payment:{remainingAmount:"0.00",status:"paid"}}});}
    if(path.endsWith("/godowns"))return route.fulfill({json:{items:[{id:"cccccccc-cccc-4ccc-8ccc-cccccccccccc",name:"Main Store",is_default:true}]}});
    if(path.endsWith("/stock")&&method==="GET")return route.fulfill({json:{items:[]}});
    if(path.endsWith("/reports/summary")&&method==="GET")return route.fulfill({json:{from:"2026-12-04",to:"2026-12-04",invoiceTotals:[],taxSummary:[],paymentSummary:[],outstanding:[],stockValuation:[],profitAndLoss:{salesRevenue:"42.00",purchaseAmount:"0.00",costOfGoodsSold:"30.00",grossProfit:"12.00",otherIncome:"0.00",expenses:"0.00",netProfit:"12.00"}}});
    if(path.endsWith("/transactions")&&method==="GET")return route.fulfill({json:{items:createdTransaction?[createdTransaction]:[]}});
    if(path.endsWith("/transactions")&&method==="POST"){const body=route.request().postDataJSON();createdTransaction={id:"ffffffff-ffff-4fff-8fff-ffffffffffff",transaction_date:body.transactionDate,transaction_type:body.transactionType,category:body.category,amount:body.amount,payment_mode:body.paymentMode,notes:body.notes};return route.fulfill({status:201,json:{transaction:createdTransaction}});}
    if(path.endsWith("/stock/adjustments")&&method==="POST")return route.fulfill({status:201,json:{movementId:"dddddddd-dddd-4ddd-8ddd-dddddddddddd",balance:"5.000"}});
    return route.fulfill({status:404,json:{error:"Unexpected general-mode E2E request: "+method+" "+path}});
  });
}

test("restores a cloud session and posts a formal sale return", async ({ page }) => {
  await mockCloudApi(page);
  await page.goto("/cloud.html");

  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  const wineNav = page.getByRole("navigation");
  for (const label of ["Products / Brand Master","Suppliers","Purchase","Purchase Bills","Purchase Expenses & TCS","Stock Management","Wholesale Parties","Wholesale Rates","Wholesale Sales","Counter Sales","Sales Bills","Stock Ledger","Daily Closing","Reports","User Access","Settings"]) {
    await expect(wineNav.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  await wineNav.getByRole("button", { name: "Wholesale Parties", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Wholesale Parties", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Suppliers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Suppliers", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Purchase Bills", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Purchase Bills", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Purchase Expenses & TCS", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Purchase Expenses & TCS", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Sales Bills", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sales Bills", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Stock Ledger", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Stock Ledger", exact: true }).last()).toBeVisible();
  await wineNav.getByRole("button", { name: "Products / Brand Master" }).click();
  await expect(page.getByText("Reserve Whisky")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Sales / Purchase Returns" }).click();
  await expect(page.getByRole("heading", { name: "Sale / Purchase Returns" })).toBeVisible();
  await page.getByLabel("Original wholesale invoice / counter receipt").selectOption("wholesale_invoice:" + invoiceId);
  await page.getByLabel("Return qty").fill("1");
  await page.getByLabel("Reason (minimum 5 characters)").fill("Customer returned sealed bottle");

  await page.getByRole("button", { name: "Post return document" }).click();
  await expect(page.getByText("Formal return document posted; stock and party ledger updated.")).toBeVisible();
});

test("posts a counter sale return with a selected refund settlement mode", async ({ page }) => {
  const state = await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Sales / Purchase Returns" }).click();
  await page.getByLabel("Original wholesale invoice / counter receipt").selectOption("counter_sale:cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  await expect(page.getByLabel("Refund settlement")).toBeVisible();
  await page.getByLabel("Refund settlement").selectOption("upi");
  await page.getByLabel("Return qty").fill("1");
  await page.getByLabel("Reason (minimum 5 characters)").fill("Counter customer returned sealed bottle");
  await page.getByRole("button", { name: "Post return document" }).click();

  await expect(page.getByText("Counter sale return posted; stock and original tax snapshot updated.")).toBeVisible();
  expect(state.postedCounterReturn?.originalSourceType).toBe("counter_sale");
  expect(state.postedCounterReturn?.settlementMode).toBe("upi");
  expect(state.postedCounterReturn?.lines?.[0]?.bottleQuantity).toBe("1");
});

test("posts a purchase with a saved tax rule and reverses the original tax on partial purchase return", async ({ page }) => {
  const state = await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Purchase", exact: true }).click();
  await page.locator(".co-form select").nth(0).selectOption("99999999-9999-4999-8999-999999999998");
  await page.locator(".co-form select").nth(2).selectOption(productId);
  await page.getByLabel("Cases").fill("1");
  await page.getByLabel("Loose bottles").fill("0");
  await page.locator(".co-form select").nth(3).selectOption("bottle");
  await page.getByLabel("Rate", { exact: true }).fill("100");
  await page.getByLabel("GST 5%").check();
  await page.getByRole("button", { name: "Post Purchase Inward" }).click();
  await expect(page.getByText(/Purchase receipt posted and stock updated/)).toBeVisible();
  expect(state.postedPurchase?.lines?.[0]?.taxComponents).toEqual([{ ruleId: "gst-5", ratePercent: 5, taxCreditable: false }]);

  await page.getByRole("navigation").getByRole("button", { name: "Sales / Purchase Returns" }).click();
  await page.getByLabel("Return type").selectOption("purchase_return");
  await page.getByLabel("Original purchase receipt").selectOption("purchase_receipt:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  await page.getByLabel("Return qty").fill("6");
  await page.getByLabel("Reason (minimum 5 characters)").fill("Supplier accepted sealed stock");
  await page.getByRole("button", { name: "Post return document" }).click();
  await expect(page.getByText(/Original purchase tax reversed/)).toBeVisible();
  expect(state.postedPurchaseReturn?.returnType).toBe("purchase_return");
  expect(state.postedPurchaseReturn?.lines?.[0]?.bottleQuantity).toBe("6");
});

test("edits a Wine Shop product without changing its bottle conversion", async ({ page }) => {
  await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Products / Brand Master" }).click();
  await expect(page.getByRole("button", { name: "Smart Scan" })).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Sale price per bottle", { exact: true }).fill("700");
  await page.getByRole("button", { name: "Update product" }).click();
  await expect(page.getByText("Product updated.")).toBeVisible();
});

test("general business mode supports shared product, party and stock workflows", async ({ page }) => {
  await mockGeneralCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E General Store" })).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Items & Stock", exact: true }).click();
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Product name").fill("General Store Rice");
  await page.getByLabel("Base unit").fill("kg");
  await page.getByLabel("Sale price").fill("40");
  await page.getByLabel("GST rate %").fill("5");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText("Product created successfully.")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Parties" }).click();
  await page.getByRole("button", { name: "Add party" }).click();
  await page.getByLabel("Party name").fill("E2E Supplier");
  await page.getByLabel("Party type").selectOption("both");
  await page.getByRole("button", { name: "Save party" }).click();
  await expect(page.getByText("Party created successfully.")).toBeVisible();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Phone").fill("9000000002");
  await page.getByRole("button", { name: "Update party" }).click();
  await expect(page.getByText("Party updated successfully.")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Godowns & Stock" }).click();
  await page.getByRole("button", { name: "Stock Adjustments" }).click();
  await page.getByLabel("Product").selectOption("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  await page.getByLabel("Stock location").selectOption("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  await page.getByLabel("Quantity").fill("5");
  await page.getByLabel("Reason").fill("Opening inventory count");
  await page.getByRole("button", { name: "Post stock movement" }).click();
  await expect(page.getByText("Stock movement posted successfully.")).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Sales & POS" }).click();
  await expect(page.getByRole("heading", { name: "Sales Invoices", exact: true })).toBeVisible();
  await page.getByLabel("Product").selectOption("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  await page.getByLabel("Payment received / paid (optional)").fill("32");
  await page.getByRole("button", { name: "Post invoice" }).click();
  await expect(page.getByText(/Invoice .* posted successfully/)).toBeVisible();
  await page.getByRole("button", { name: "Receive" }).click();
  await page.getByLabel("Amount").fill("10");
  await page.getByRole("button", { name: "Post payment" }).click();
  await expect(page.getByText("Payment posted successfully. Outstanding balance ₹0.00.")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Reports & GST" }).click();
  await expect(page.getByRole("heading", { name: "Business Reports" })).toBeVisible();
  await expect(page.getByText("₹42.00")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Income & Expenses" }).click();
  await expect(page.getByRole("heading", { name: "Income & Expenses", level: 2 })).toBeVisible();
  await page.getByLabel("Category").fill("Utilities");
  await page.getByLabel("Amount").fill("125.50");
  await page.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByText("Expense saved successfully.")).toBeVisible();




});


test("Cloud Digital Munimji supports voice typing, shop-scoped commands and Offline-style cards", async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((event: any) => void) | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      start() {
        const phrase: any = [{ transcript: "आजचा साठा सांगा" }];
        phrase.isFinal = true;
        this.onresult?.({ resultIndex: 0, results: [phrase] });
        this.onend?.();
      }
      stop() { this.onend?.(); }
    }
    (window as any).SpeechRecognition = FakeRecognition;
  });
  await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  await page.getByRole("button", { name: "Open Digital Munimji" }).click();
  await expect(page.getByRole("dialog", { name: "Digital Munimji assistant" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start voice input" })).toBeVisible();
  const composer = page.getByPlaceholder("मुनीमजींना काही विचारा...");
  await page.getByRole("button", { name: "Start voice input" }).click();
  await expect(composer).toHaveValue("आजचा साठा सांगा");
  await composer.fill("Reserve Whisky चा स्टॉक किती आहे?");
  await page.getByRole("button", { name: "पाठवा" }).click();
  await expect(page.getByText("Reserve Whisky चे 12 बाटल्या उपलब्ध आहेत.")).toBeVisible();
  await expect(page.getByText("उपलब्ध साठा")).toBeVisible();
  await expect(page.getByText("12.000 BTL")).toBeVisible();
});


test("Cloud Wine Shop browser journey posts counter sale, counter return, daily close and reconciled report", async ({ page }) => {
  const state = await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();

  await page.getByRole("navigation").getByRole("button", { name: "Counter Sales" }).click();
  await page.locator(".co-line select").first().selectOption(productId);
  await page.getByLabel("Bottle quantity").fill("1");
  await page.getByLabel("Rate per bottle").fill("105");
  await page.getByLabel("Payment mode").selectOption("upi");
  await page.getByRole("button", { name: "Post Counter Sales" }).click();
  await expect(page.getByText("Counter sale posted.")).toBeVisible();
  expect(state.postedCounterSale?.lines?.[0]?.paymentMode).toBe("upi");

  await page.getByRole("navigation").getByRole("button", { name: "Sales / Purchase Returns" }).click();
  await page.getByLabel("Original wholesale invoice / counter receipt").selectOption("counter_sale:cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  await page.getByLabel("Refund settlement").selectOption("upi");
  await page.getByLabel("Return qty").fill("1");
  await page.getByLabel("Reason (minimum 5 characters)").fill("Customer returned sealed bottle");
  await page.getByRole("button", { name: "Post return document" }).click();
  await expect(page.getByText("Counter sale return posted; stock and original tax snapshot updated.")).toBeVisible();
  expect(state.postedCounterReturn?.settlementMode).toBe("upi");

  await page.getByRole("navigation").getByRole("button", { name: "Daily Closing" }).click();
  await page.locator(".co-qty").first().fill("11");
  await page.getByRole("button", { name: "Finalize daily close" }).click();
  await expect(page.getByText(/Daily closing finalized/)).toBeVisible();
  expect(state.postedClosing?.physicalCounts?.[0]?.physicalBottles).toBe("11");

  await page.getByRole("navigation").getByRole("button", { name: "Reports" }).click();
  await page.getByRole("button", { name: "Run report" }).click();
  await expect(page.getByRole("heading", { name: "Reports", exact: true }).last().last().last()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Daily closings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Profit and loss" })).toBeVisible();
  await expect(page.getByText("5500.00")).toBeVisible();
});


test("Cloud Munimji navigates only to a role-visible Cloud tab", async ({ page }) => {
  await mockCloudApi(page);
  await page.goto("/cloud.html");
  await expect(page.getByRole("heading", { name: "E2E Wine Shop" })).toBeVisible();
  await page.getByRole("button", { name: "Open Digital Munimji" }).click();
  await page.getByPlaceholder("मुनीमजींना काही विचारा...").fill("Reports उघडा");
  await page.getByRole("button", { name: "पाठवा" }).click();
  await expect(page.getByRole("heading", { name: "Reports", exact: true }).last()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Digital Munimji assistant" })).toHaveCount(0);
});
