import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLiquorProductList, validateLiquorProductScanInput } from "./liquorProductScanner.ts";

test("product list scan accepts bounded supported image and PDF payloads",()=>{
 assert.deepEqual(validateLiquorProductScanInput({fileBase64:"YWJj",mimeType:"image/jpeg",fileName:"catalog.jpg"}),{fileBase64:"YWJj",mimeType:"image/jpeg",fileName:"catalog.jpg"});
 assert.throws(()=>validateLiquorProductScanInput({fileBase64:"YWJj",mimeType:"image/svg+xml"}),/JPG, PNG, WEBP or PDF/);
 assert.throws(()=>validateLiquorProductScanInput({fileBase64:"not base64!",mimeType:"image/jpeg"}),/empty, invalid or too large/);
 assert.throws(()=>validateLiquorProductScanInput({fileBase64:"YWJj",mimeType:"image/jpeg",extra:true}),/unsupported properties/);
});

test("product list normalization preserves extracted facts and marks missing values for review",()=>{
 const result=normalizeLiquorProductList({items:[{name:"Blended Whisky",brand:"Example",volumeMl:750,bottlesPerCase:12,purchasePrice:100,salePrice:140,mrp:160}]});
 assert.equal(result.items[0]?.volumeMl,750);
 assert.equal(result.items[0]?.bottlesPerCase,12);
 assert.equal(result.items[0]?.purchasePrice,"100");
 assert.equal(result.items[0]?.wholesalePrice,null);
});

test("product list normalization rejects invalid rows and does not infer required bottle facts",()=>{
 assert.throws(()=>normalizeLiquorProductList({items:[{name:"Whisky",brand:"Example",volumeMl:-1,bottlesPerCase:12}]}),/invalid or missing/);
 const result=normalizeLiquorProductList({items:[{name:"Unknown size",brand:"Example"}]});
 assert.equal(result.items[0]?.volumeMl,0);
 assert.equal(result.items[0]?.bottlesPerCase,0);
});
