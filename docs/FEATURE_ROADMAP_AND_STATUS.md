> **Current verification pointer (2026-12-29):** This feature matrix is historical unless verified against current code/tests. The active implementation scope is Wine/Liquor Shop Cloud↔Offline parity only; other business modes are deferred. Read [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md), [AI_HANDOFF.md](AI_HANDOFF.md), and [LIQUOR_CLOUD_OFFLINE_PARITY.md](LIQUOR_CLOUD_OFFLINE_PARITY.md) for live state.

> **Current verification pointer (2026-12-25):** The feature matrix and version/date labels below are historical. Do not infer live readiness from this document alone. Quotations are complete and must not be reimplemented. Current environment, main SHA, latest CI, Supabase migration state, Vercel deployment and blockers are maintained in [CURRENT_ENVIRONMENT_STATUS.md](CURRENT_ENVIRONMENT_STATUS.md).

# 📊 Billing On Hand - फिचर प्रगती अहवाल व रोडमॅप (Feature Status & Roadmap)

**दस्तऐवज निर्मिती दिनांक:** ३ ऑक्टोबर २०२६  
**अ‍ॅप आवृत्ती:** v1.0.89  
**डेव्हलपर व लेखक:** Rupesh Gadkhe (`devrupeshgadkhe`)

---

## 📌 १. मुख्य उद्दिष्ट आणि सिस्टीम आर्किटेक्चर (System Architecture)
Billing On Hand हे भारतीय किरकोळ आणि घाऊक व्यापाऱ्यांसाठी (Retailers & Wholesalers) बनवलेले **१००% ऑफलाइन-फर्स्ट, सुरक्षित आणि आधुनिक GST ERP व बिलिंग सॉफ्टवेअर** आहे.

---

## 📋 २. सद्यस्थिती आणि पूर्ण झालेली वैशिष्ट्ये (Completed Features - 100%)

### ✅ अ. विक्री आणि खरेदी बिलिंग (Sales & Invoicing - `InvoicingView.tsx`)
- [x] **कॅश, बँक आणि उधारी (Unpaid/Credit) बिलिंग:** ग्राहकानुसार पेमेंट पर्याय.
- [x] **मल्टि-आइटम बिलिंग आणि बारकोड स्कॅनिंग:** त्वरित बारकोड स्कॅनर सपोर्ट.
- [x] **जीएसटी कर रचना (GST Slabs):** CGST, SGST आणि आंतरराज्य IGST (0%, 5%, 12%, 18%, 28%) स्वयंचलित गणना.
- [x] **अतिरिक्त शुल्क (Extra Charges):** ट्रान्सपोर्ट, डिलिव्हरी, पॅकिंग किंवा लेबर चार्जेस बिलामध्ये जोडणे.
- [x] **सेल रिटर्न आणि परतावा (Credit & Debit Notes):** मूळ बिलाचा संदर्भ ठेवून माल परतावा नोंद.
- [x] **एआय इनव्हॉइस स्कॅनर (AI OCR):** कागदी बिल किंवा पीडीएफ फोटो स्कॅन करून थेट कॉम्प्युटरमध्ये नोंद करणे.
- [x] **व्हॉट्सअ‍ॅप शेअरिंग आणि प्रिंट:** थर्मल (58mm/80mm) व A4/A5 बिल प्रिंटिंग व थेट व्हॉट्सअ‍ॅप मेसेज.

---

### ✅ ब. कोटेशन आणि अंदाजपत्रक (Quotations & Estimates - `QuotationsView.tsx`)
- [x] **कोटेशन निर्मिती व व्यवस्थापन:** Draft, Sent, Accepted आणि Rejected स्टेट्स ट्रॅकिंग.
- [x] **१-क्लिक कन्व्हर्ट टू इनव्हॉइस:** ग्राहक कोटेशन मान्य करतोच १-क्लिकमध्ये त्याचे थेट पक्क्या बिलात रूपांतर.
- [x] **कोटेशन प्रिंट टेम्पलेट (`QuotationPrintModal.tsx`):** कंपनी लोगो, जीएसटी आणि अटी-शर्तींसह प्रिंट.

---

### ✅ क. डिलिव्हरी चलान (Delivery Challans - `DeliveryChallansView.tsx`)
- [x] **चलान व्यवस्थापन:** वाहन क्रमांक (Vehicle No), ट्रान्सपोर्टर, ई-वे बिल क्रमांक आणि डिलिव्हरी ठिकाण.
- [x] **चलान ते बिल रूपांतर:** माल पोहोचल्यानंतर चलानचे थेट विक्री बिलामध्ये रूपांतर.
- [x] **चलान प्रिंट (`ChallanPrintModal.tsx`):** वाहतूक आणि गेट पाससाठी कायदेशीर चलान फॉरमॅट.

---

### ✅ ड. स्टॉक आणि इन्व्हेंटरी (Inventory & Stock - `ItemsView.tsx`)
- [x] **लाईव्ह स्टॉक ट्रॅकिंग:** खरेदी व विक्री झाल्यावर स्टॉक आपोआप कमी/जास्त होणे.
- [x] **किमान स्टॉक अलर्ट (Low Stock Alerts):** माल संपत आल्यास लाल रंगात धोक्याची सूचना.
- [x] **एआय मल्टि-आइटम स्कॅनर (`ItemsScanModal.tsx`):** अनेक वस्तूंचे फोटो स्कॅन करून एकदम स्टॉक तयार करणे.
- [x] **बारकोड लेबल्स:** उत्पादनांसाठी बारकोड जनरेटर व प्रिंटिंग.

---

### ✅ इ. ग्राहक व सप्लायर खातेवही (Parties & Khata - `PartiesView.tsx`)
- [x] **ग्राहक व सप्लायर प्रोफाईल:** GSTIN, पत्ता, पॅन कार्ड आणि फोन नंबर व्यवस्थापन.
- [x] **उधारी खातेवही (Khata Ledger):** कोणती पार्टी किती देणे/घेणे बाकी आहे याचे अचूक रेकॉर्ड.
- [x] **पेमेंट रिमाइंडर्स:** व्हॉट्सअ‍ॅपवरून एका क्लिकवर थकबाकी वसुलीचा संदेश पाठवणे.

---

### ✅ फ. खर्च व इतर व्यवहार (Expenses & Transactions - `TransactionsView.tsx`)
- [x] **पेमेंट इन (Payment In) आणि पेमेंट आऊट (Payment Out):** उधारी वसूल आणि सप्लायरला दिलेली रक्कम.
- [x] **दैनिक खर्च ट्रॅकर:** वीज बिल, दुकानाचे भाडे, कर्मचाऱ्यांचा पगार, चहा-नाश्ता, पेट्रोल इत्यादी खर्चांची नोंद.

---

### ✅ ग. जीएसटी आणि नफा-तोटा अहवाल (GST Reports & Analytics - `ReportsView.tsx`)
- [x] **GSTR-1 रिपोर्ट:** B2B, B2CL, B2CS आणि HSN नुसार जीएसटी विवरणपत्र.
- [x] **GSTR-3B रिपोर्ट:** इनपुट टॅक्स क्रेडिट (ITC) आणि एकूण कर दायित्व.
- [x] **नफा-तोटा पत्रक (Profit & Loss):** ग्रॉस प्रॉफिट, नेट प्रॉफिट आणि ऑपरेटिंग खर्च.
- [x] **डे बुक आणि स्टॉक व्हॅल्युएशन:** रोजची आवक-जावक व गोदामातील मालाचे मूल्य.

---

### ✅ ह. ऑफर्स आणि डिस्काउंट स्कीम्स (Offers & Schemes - `OffersView.tsx`)
- [x] **टक्केवारी व रोख सवलत (Percentage/Flat Discount):** सणासुदीच्या काळातील ऑफर्स.
- [x] **बाय X गेट Y (Buy 1 Get 1 Free):** एकावर एक मोफत योजना.
- [x] **किमान खरेदी मर्यादा (Minimum Cart Value):** ठरावीक रकमेच्या खरेदीवर विशेष सवलत.

---

### ✅ ई. मल्टि-युझर व परमिशन (Access Control - `AccessControlView.tsx`)
- [x] **रोल आधारित सुरक्षा:** Admin, Manager, Billing Clerk आणि View-Only ऑपरेटर.
- [x] **परमिशन लॉक:** बिल डिलीट करणे, जुना भाव बदलणे किंवा नफा रिपोर्ट बघण्यावर नियंत्रण.

---

### ✅ ज. सेटिंग्ज आणि सुरक्षा (Settings & Safeguards - `SettingsView.tsx`)
- [x] **मल्टि-बिझनेस प्रोफाईल:** एकाच सॉफ्टवेअरमध्ये अनेक दुकाने किंवा कंपन्या चालवणे.
- [x] **गुगल ड्राइव्ह ऑटो-बॅकअप:** इंटरनेट सुरू होताच क्लाउडवर स्वयंचलित सुरक्षित बॅकअप.
- [x] **फॅक्टरी हार्ड रिसेट (Wipe All Data):** कन्फर्मेशन आणि सेफगार्डसह डेटाबेस स्वच्छ करण्याची सोय.
- [x] **व्हाईट स्क्रीन प्रतिबंध (Error Boundary & Resilient Recovery):** कोणतीही तांत्रिक अडचण आल्यास सॉफ्टवेअर क्रॅश न होता आपोआप रिकव्हर होण्याची सुरक्षा.

---

### ✅ झ. डिजिटल मुनीमजी व्हॉइस असिस्टंट (AI Voice Assistant - `MunimjiDrawer.tsx`)
- [x] **युनिफॉईड मराठी/हिंदी/इंग्रजी पुरुष आवाज (Unified Male Voice):** मॉडेल किंवा एपीआय की बदलली तरी आवाज बदलत नाही.
- [x] **व्हॉइस कमांड्सद्वारे बिझनेस ऑपरेशन्स:** "५०० रुपयांचे बिल बनवा", "रमेशचे खाते दाखवा", "स्टॉक तपासा" अशा आज्ञांवर थेट काम.
- [x] **मल्टि-की पूल रोटेशन:** जेमिनीच्या अनेक कीज स्वयंचलित रोटेट करून अखंडित सेवा.

### ✅ ञ. बॅच नंबर आणि एक्सपायरी डेट व्यवस्थापन (Phase 4: Batch & Expiry Tracking - `ItemsView.tsx` & `InvoicingView.tsx`)
- [x] **बॅच क्रमांक व निर्मिती दिनांक (Batch No & Mfg Date):** फार्मसी, किराणा, बियाणे व FMCG साठी अचूक बॅच नोंद.
- [x] **मुदत समाप्ती ट्रॅकिंग (Expiry Date Tracking):** पुढील ४५ दिवसांत मुदत संपणारा (Near Expiry) आणि मुदत संपलेला (Expired) माल त्वरित ओळखणे.
- [x] **इन्व्हेंटरी फिल्टर टॅब्स व अलर्ट्स:** ऑल आयटम्स, कमी साठा, एक्सपायरी अलर्ट्स आणि एक्सपायर्ड स्टॉक स्वतंत्र वर्गवारी.
- [x] **बिलावर बॅच व एक्सपायरी प्रिंट:** थर्मल आणि A4/A5 पावत्यांवर बॅच क्र. आणि एक्सपायरी तारीख आपोआप प्रिंट होणे.
- [x] **मुनीमजी एआय सिंक आणि ऑटो-मिनिमाइज:** "कोणता माल एक्सपायर होत आहे?", "एक्सपायरी स्टॉक दाखवा" अशा व्हॉइस कमांड्सवर थेट उत्तर आणि नेव्हिगेशन होताच मुनीमजी ड्रॉवर ऑटो-मिनिमाइज होणे.

### ✅ ट. ई-वे बिल आणि E-Invoice थेट सरकारी JSON जनरेटर (Phase 5: E-Way Bill & E-Invoice - `EWayBillModal.tsx`)
- [x] **अधिकृत NIC Government Standard E-Way Bill Schema (eWayBillJSON):** जीएसटी पोर्टलवर बल्क अपलोड करण्यासाठी १००% अचूक JSON जनरेशन.
- [x] **IRP E-Invoice Schema v1.03:** B2B, B2G, Deemed Exports आणि Reverse Charge सह कायदेशीर इलेक्ट्रॉनिक इनव्हॉइस पेलोड.
- [x] **डिलिव्हरी चलान व विक्री बिल एकत्रीकरण:** Sales Invoice, Delivery Challan आणि Credit Notes मधून एका क्लिकवर थेट ई-वे बिल निर्मिती.
- [x] **पार्ट-A व पार्ट-B वाहतूक माहिती व व्हेलिडेशन:** व्हेईकल नंबर, ट्रान्सपोर्टर आयडी, अंतर (KM) आणि ६ अंकी पिनकोडचे अचूक थेट प्रमाणीकरण.
- [x] **थेट ई-वे स्लिप प्रिंट व QR कोड (Rule 138 Transit Pass):** प्रिंट, डाऊनलोड आणि क्लिपबोर्ड कॉपी पर्यायांसह.
- [x] **मुनीमजी एआय सिंक आणि ऑटो-नेव्हिगेशन:** "ई-वे बिल बनवा", "E-Invoice तयार करा" अशा व्हॉइस व टेक्स्ट कमांड्सवर थेट नेव्हिगेशन आणि ऑटो-मिनिमाईज.

### ✅ ठ. कस्टम थर्मल बिल डिझायनर (Phase 6: Custom Thermal Bill Designer - `ThermalDesignerModal.tsx` & `SettingsView.tsx`)
- [x] **थर्मल प्रिंटर लेआउट एडिटर (58mm & 80mm):** थर्मल पावत्यांचे हेडर, फूटर, लोगो, बारकोड आणि फॉन्ट आकाराचे संपूर्ण कस्टमायझेशन.
- [x] **डायनॅमिक UPI QR कोड जनरेटर:** दुकानदाराचा UPI ID आणि दुकान नावावरून रिअल-टाइम स्कॅन करण्यायोग्य QR कोड निर्मिती.
- [x] **द्विभाषी मराठी/इंग्रजी लेबल्स:** पावत्यांवरील मजकूर मराठी, इंग्रजी किंवा दोन्ही भाषांमध्ये सेट करण्याची सोय.
- [x] **प्रीसेट टेम्पलेट्स:** रिटेल स्टोअर, सुपरमार्केट, मेडिकल/फार्मा, रेस्टॉरंट KOT आणि मिनिमल असे ५ डिझाईन प्रिसेट्स.
- [x] **मुनीमजी एआय सिंक व सेटिंग्ज एकत्रीकरण:** "थर्मल बिल डिझाईन बदला", "प्रिन्ट सेटिंग्ज उघडा" या आज्ञांवर थेट डिझायनर ओपन होणे.

### ✅ ड. ग्राहक लॉयल्टी आणि रिवॉर्ड पॉईंट्स प्रणाली (Phase 7: Customer Loyalty Points Scheme - `InvoicingView.tsx`, `PartiesView.tsx`, `SettingsView.tsx`, `InvoicePrintModal.tsx`)
- [x] **कस्टमायझेबल लॉयल्टी नियम इंजिन (`SettingsView.tsx`):** प्रत्येक ₹१०० च्या खरेदीवर किती पॉईंट्स मिळणार, १ पॉईंटचे रुपयांमधील मूल्य, किमान रिडेम्पशन मर्यादा, आणि एका बिलावर कमाल रिडेम्पशन टक्केवारी (% Cap).
- [x] **कस्टमर पॉईंट लेजर व मॉडेल (`Party` in `types.ts` व `server.ts`):** शिल्लक पॉईंट्स (Balance), एकूण मिळालेले (Lifetime Earned), वापरलेले (Redeemed) आणि प्रत्येक व्यवहाराची तारीख व बिलासह नोंद (Audit Ledger).
- [x] **POS बिलिंगमध्ये थेट पॉईंट रिडेम्पशन व सवलत (`InvoicingView.tsx`):** ग्राहक निवडताच त्याचे शिल्लक पॉईंट्स व रोख मूल्य दिसणे, 'Redeem Max Eligible' किंवा इच्छित पॉईंट्स वापरून बिलात त्वरित रोख सवलत मिळणे आणि शिल्लक रकमेवर नवीन पॉईंट्स जमा होणे.
- [x] **ग्राहक व्यवस्थापन व मॅन्युअल बोनस/ॲडजस्टमेंट (`PartiesView.tsx`):** पार्टी लिस्टमध्ये स्टार बॅज, स्वतंत्र 'Loyalty Ledger Modal' मध्ये संपूर्ण व्यवहारांचा तक्ता, आणि दुकानदारासाठी हाताने बोनस पॉईंट्स जमा/कपात करण्याची सोय (Reason Note सह).
- [x] **थर्मल व A4 बिलांवर पॉईंट्स प्रिंटिंग (`InvoicePrintModal.tsx` व `ThermalDesignerModal.tsx`):** बिलावर पॉईंट्स सवलत व या बिलावर मिळालेले नवीन पॉईंट्स आपोआप छापणे, सोबत थर्मल डिझायनरमध्ये चालू/बंद करण्याचा टॉगल.
- [x] **डिजिटल मुनीमजी व्हॉइस असिस्टंट सिंक (`MunimjiDrawer.tsx` व `server.ts`):** "रमेशचे लॉयल्टी पॉईंट्स किती आहेत?", "लॉयल्टी पॉईंट्स दाखवा" या आवाजी आज्ञांवर थेट अचूक उत्तर व ऑटो-मिनिमाईज.

### ✅ ढ. स्वयंचलित दैनिक ईमेल अहवाल व शेड्युलर (Phase 8: Automated Scheduled Email Reports - `eodReportService.ts`, `SettingsView.tsx`, `ReportsView.tsx`)
- [x] **दैनंदिन डे-एंड EOD सारांश इंजिन (`src/server/eodReportService.ts`):** दिवसाची एकूण निव्वळ विक्री, गल्ल्यातील प्रत्यक्ष रोख शिल्लक (Cash in Hand), UPI/बँक ऑनलाइन जमा, उधारी बाकी, परत आलेला माल, दुकान खर्च, अंदाजित नफा आणि ग्रॉस मार्जिन % ची स्वयंचलित परिगणना.
- [x] **मोबाइल-फ्रेंडली ब्रँडेड HTML ईमेल टेम्पलेट (`buildEodHtmlEmail`):** दुकानाचे नाव, GSTIN, पत्ता व फोनसह आकर्षक ४ KPI कार्ड्स, विक्री व जमा तक्ता, GST कर विभाजन, सर्वाधिक खप झालेले ५ आयटम्स, आणि कमी साठा/ऑर्डर आवश्यक मालाचा स्पष्ट अलर्ट.
- [x] **बॅकग्राउंड ऑटोमेटेड शेड्युलर (`checkScheduledEodEmailJob`):** ६०-सेकंदांचा सुरक्षित टाइमर दुकान बंद होताना निश्चित केलेल्या वेळेस (उदा. रात्री ९:०० वाजता) मालकाच्या ईमेलवर स्वयंचलित अहवाल पाठवतो.
- [x] **सेटिंग्ज पॅनेल व SMTP कॉन्फिगरेशन (`SettingsView.tsx`):** मुख्य ईमेल, CC ईमेल्स, वेळ निवड, अहवालातील विभागांचे चेकबॉक्सेस, पर्यायी Gmail App Password/SMTP सपोर्ट, चाचणी अहवाल बटन आणि थेट लाईव्ह HTML प्रिव्ह्यू मोडल.
- [x] **रिपोर्ट्स पेजवरून १-क्लिक मॅन्युअल ईमेल (`ReportsView.tsx`):** 'ईमेल अहवाल (Email EOD)' बटणावरून आजचा किंवा निवडक तारखेचा अहवाल १-क्लिकमध्ये तात्काळ पाठवण्याची सोय.
- [x] **डिजिटल मुनीमजी व्हॉइस सिंक (`server.ts`):** "आजचा डे-एंड ईमेल पाठवा", "ईमेल रिपोर्ट पाठवा" या व्हॉइस कमांड्सवर थेट अहवाल पाठवून मुनीमजी आवाजी खात्री देतो व ऑटो-मिनीमाइज होतो.

### ✅ ण. मल्टि-गोदाम व अंतर्गत स्टॉक ट्रान्सफर व्यवस्थापन (Phase 9: Multi-Godown / Warehouse & Stock Transfer - `GodownsView.tsx`, `StockTransferPrintModal.tsx`, `server.ts`)
- [x] **मल्टि-गोदाम निर्मिती व मॅनेजमेंट (`GodownsView.tsx`):** मुख्य दुकान, वेअरहाऊस १, कोल्ड स्टोरेज, डेपो अशा अनेक गोदामांची नोंद, पत्ता, व्यवस्थापक (मॅनेजर) व फोन नंबरसह स्वतंत्र व्यवस्थापन.
- [x] **गोदामनिहाय इन्व्हेंटरी बॅलन्स (`godownStock` in `Item`):** प्रत्येक प्रॉडक्टचा कोणत्या गोदामात किती साठा आहे याचे रिअल-टाइम ब्रेकडाउन आणि स्टॉक व्हॅल्यूएशन.
- [x] **अंतर्गत माल ट्रान्सफर व्हॉउचर्स (`StockTransferVoucher`):** सोर्स गोदामातून डेस्टिनेशन गोदामात माल पाठवण्याचे व्हॉउचर, बॅच क्र., एक्सपायरी, कमाल उपलब्ध साठा मर्यादा आणि वाहन/ड्रायव्हर नोंदीसह.
- [x] **स्वयंचलित साठा कपात व रिव्हर्सल इंजिन (`server.ts`):** ट्रान्सफर होताच सोर्स गोदामातून साठा वजा होऊन डेस्टिनेशन गोदामात जमा होणे, आणि व्हॉउचर रद्द (Cancel) केल्यास साठा पूर्ववत रिव्हर्स होण्याची संपूर्ण सुरक्षा.
- [x] **डिलिव्हरी ट्रान्झिट पास प्रिंटिंग (`StockTransferPrintModal.tsx`):** 80mm थर्मल व A4 फॉरमॅटमध्ये ड्रायव्हर/वाहन पावती, मालाचा तपशील व स्वाक्षरीसह कायदेशीर स्टॉक ट्रान्सफर पास प्रिंट.
- [x] **डायनॅमिक GST टॅक्स स्लॅब प्रणाली (`ItemsView.tsx`, `ItemsScanModal.tsx`, `InvoicingView.tsx`):** फिक्स ड्रॉपडाउनऐवजी कोणत्याही स्कॅन केलेल्या बिलावरील नवीन किंवा पॉईंटमधील GST दर (उदा. ०.२५%, ३%, ७.५%, १८%, २८% इत्यादी) सहज स्वीकारणे व मॅन्युअल इनपुट.
- [x] **GST आणि नॉन-GST (Non-GST / Bill of Supply) ड्युअल बिलिंग मोड (`InvoicingView.tsx`, `InvoicePrintModal.tsx`, `SettingsView.tsx`):**
  - **१-क्लिक कायमस्वरूपी स्विच (Persistent Switcher):** POS बिलिंगवर 'GST Bill' आणि 'Non-GST (साधी पावती)' पर्याय. एकदा निवडलेला मोड आपोआप सेव्ह राहतो, त्यामुळे पुढील बिलांना पुन्हा चेंज करण्याची गरज पडत नाही.
  - **नॉन-GST बिलावर संपूर्ण टॅक्स घटक अदृश्य:** नॉन-GST मोड निवडल्यावर बिलातील सर्व GST कॅल्क्युलेशन्स (CGST, SGST, IGST), GST% कॉलम, HSN कोड आणि GSTIN नंबर स्क्रीनवरून तसेच A4/A5/थर्मल प्रिंटवरून पूर्णपणे काढून टाकले जातात.
  - **मुनीमजी व्हॉइस सिंक (`server.ts` & `munimjiPool.ts`):** "नॉन जीएसटी बिल दे", "विना जीएसटी साधे बिल बनवा" या आज्ञेवर मुनीमजी आपोआप विना-टॅक्स पावती तयार करतो.
- [x] **अँटी-टॅम्परिंग व सिक्युरिटी शील्ड (`main.cjs`, `App.tsx`, `SettingsView.tsx`):**
  - **F12 आणि इन्स्पेक्ट ब्लॉक (Anti-DevTools & Anti-Piracy):** ॲप्लिकेशन मॅनिप्युलेट किंवा पायरेट होऊ नये म्हणून F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C, Ctrl+U आणि राईट-क्लिक इन्स्पेक्ट पूर्णपणे ब्लॉक व सुरक्षित केले आहे.
  - **GitHub रिलीज लिंक हाइड (Privacy Shield):** सेटिंग्ज पॅनेलमधून GitHub रिपॉझिटरी व रिलीज पेजेसच्या थेट लिंक्स काढून पूर्णपणे सुरक्षित केल्या आहेत.
  - **सीमलेस १-क्लिक NSIS ऑटो-अपडेटर रिझोल्यूशन (`main.cjs`, `package.json`, `App.tsx`):** डेस्कटॉप ॲप अपडेट होताना व्हर्जन न बदलणे आणि लूपमध्ये अडकण्याचा बग १-क्लिक सायलेंट बॅकग्राउंड अपग्रेड (`oneClick: true`, `perMachine: false`, `allowElevation: false`, `runAfterFinish: true`) आणि `installAndRelaunch()` द्वारे पूर्णपणे सोडवण्यात आला असून, रनटाइम व्हर्जन डायनॅमिकली डिस्प्ले होते (v1.0.101+).
- [x] **डिजिटल मुनीमजी व्हॉइस एकत्रीकरण (`MunimjiDrawer.tsx` व `server.ts`):** "गोदाम दाखवा", "गोदामातील साठा किती आहे" या व्हॉइस कमांड्सवर थेट अचूक माहिती व ऑटो-मिनीमाइज.

---

## 🚀 ३. पुढील टप्प्यातील नियोजित फिचर्स (Next Phase Roadmap)

| क्र. | नियोजित फिचर | विवरण | प्राधान्य |
| :--- | :--- | :--- | :--- |
| १ | **Barcode Generator & Label Sticker Printing (Phase 10)** | २४-अप / ४०-अप स्टिकर शीट व थर्मल बारकोड प्रिंटरवरून प्रॉडक्ट स्टिकर्स प्रिंट करणे. | **Next / High** |
| २ | **Automated WhatsApp Payment Reminders & Invoices (Phase 11)** | ग्राहकांना थेट व्हॉट्सॲपवर PDF बिल व उधारी बाकी मेसेज पाठवणे. | High |

---

## 🛡️ ४. व्हाईट स्क्रीन आणि डेस्कटॉप सुरक्षा खात्री (Zero White-Screen & Desktop Stability)
1. **React Error Boundary:** कोणत्याही अनपेक्षित UI त्रुटीवेळी संपूर्ण पांढरी स्क्रीन न येता रिकव्हरी पॅनेल उघडते.
2. **Resilient Local Database Sync:** सर्व्हर तात्पुरता व्यस्त असल्यास सॉफ्टवेअर आपोआप ५ वेळा री-ट्राय करते.
3. **Pre-Hydration Fallback:** ॲप्लिकेशन सुरू होताना बॅकएंडशी जोडणी होईपर्यंत सुरक्षित लोडर कार्यान्वित राहतो.

---
**तयार केले:** Rupesh Gadkhe  
**GitHub Repo:** `devrupeshgadkhe/Repo_billingOnHands`


## Current authoritative implementation status — 2026-12-28
- Work only in `devrupeshgadkhe/Repo_billingOnHands` on `main`. Latest code commit: `4e66897f0992ae80f479e04fad5c7ce7983b1e48`.
- Cloud Digital Munimji reuses the exact Offline prompt; local DB/action executor remains local-only. Cloud has Marathi/Hindi/English chat, browser voice typing and speech playback, tenant/shop-scoped product/stock and Liquor purchase/counter/wholesale/return/closing/party context. Financial fields require financial-report permission; customer phone numbers are excluded. Gemini key is server-only, rate-limited; Cloud is read-only and never auto-posts.
- Munimji Cloud parity estimate ~65%; outstanding: safe Cloud action confirmation/navigation, offers/quotations/supplier comparisons, expenses/P&L/stock-leakage/self-test, broader business-mode context and continuous audio streaming.
- Liquor Shop software coverage estimate ~90% technical (not legal certification). Offline acceptance and Cloud browser counter sale→return→daily close→reports journey pass; PostgreSQL 15/16/17 integration validates Liquor API/schema lifecycle, tax snapshots, stock, party ledger, isolation and concurrency.
- Remaining Liquor gates: multi-shift closing policy/reconciliation; production stock/cash/tax/ledger reconciliation; migration 032 is source-controlled but unapplied to production; production Gemini/deployment config not changed; official Maharashtra licence/excise/tax/receipt/retention documents and qualified review. No legal 100% claim until confirmed.
- CI on code commit `4e66897f0992ae80f479e04fad5c7ce7983b1e48`: Cloud Frontend `52269774762` SUCCESS; PostgreSQL 15/16/17 `52269774735` SUCCESS; Windows Electron `52269774643` pending at this update. No production deployment, migration, destructive action or secret change.


## Latest implementation update — 2026-12-28
- Cloud Munimji now supports safe tab navigation only: server parser whitelists Cloud tab IDs; UI independently checks role-visible access before navigation. CRUD/posting actions remain disabled. Cloud Frontend run `52271364985` SUCCESS on `e6a2403b0af35a22ba08ef9266a7d9252786150d`, including full Cloud browser E2E. The previous run's only failure was an ambiguous Playwright heading selector; exact-match assertion is fixed.
- Munimji Cloud parity estimate ~70%. Remaining: explicit confirmation-based actions through existing Cloud APIs, deeper offers/quotations/supplier/expense/P&L/stock-leakage/self-test context and continuous audio streaming.
- Liquor technical coverage ~90%, not legal/production certification. Multi-shift closing/reconciliation policy, production reconciliation, production migration 032 approval, Gemini/deployment verification and official Maharashtra licence/excise/tax/receipt/retention review remain open.
- PostgreSQL run `52270986596` on previous commit `926c8e8` passed API/unit stages on PG15/16/17 but failed browser stage only due the now-fixed ambiguous selector. Windows Electron run `52270986661` was still packaging at this update; corrected commit `e6a2403` has a queued Windows run. No production changes.


## Liquor Cloud Product Master + Smart Scan — 2026-12-28 (implementation; CI pending)

- Canonical repo/branch remain `devrupeshgadkhe/Repo_billingOnHands` / `main`.
- Added `src/cloud/CloudLiquorProducts.tsx` and routed Wine/Liquor Cloud Product Master to it. The screen now follows the Offline Liquor product-master pattern: brand/product and size SKU rows, search, category/status filters, add/edit form, case-to-bottle conversion, purchase/sale/MRP/wholesale price fields and responsive table layout.
- Added Cloud Gemini product-list Smart Scan: JPG/PNG/WEBP/PDF upload (2.6 MB UI bound; server validates base64 and 3.7M-character bound), server-side existing configured Gemini key resolver, structured product extraction, draft review/edit/select, and explicit user-triggered import. Scan response is `reviewRequired: true`, `created: false`; scan never creates products or posts stock. Import uses existing tenant/shop product-create API and may partially create earlier selected rows if a later row fails; UI reports this and refreshes before retry.
- New server module: `src/server/cloud/liquorProductScanner.ts`; route: `POST /tenants/:tenantId/shops/:shopId/liquor/products/scan`, permission-gated by `liquor.purchase.manage` and restricted to active Wine/Liquor shops. Uses `getConfiguredGeminiApiKey()`; no browser key, new key store, database key, file persistence or additional Gemini credential path introduced.
- Cloud JSON body parser explicitly allows the same bounded 4 MB request envelope for the new product scan route.
- Scanner validation tests added in `src/server/cloud/liquorProductScanner.test.ts`: accepted file types/base64 bounds, unsupported properties, normalized extracted facts, invalid values and unknown bottle facts remain zero for human completion.
- Implementation commits: `ca17d6e` scanner; `62ab555` tenant/shop permission-gated route; `391d5f0` upload parser allowance; `656ed70` Cloud product UI + scan review; `97c20f8` CloudApp routing; `88d0c85` scanner tests.
- CI for final code commit `88d0c858604fbeae712cce9ccd32000887f86d96`: Cloud Frontend run `52292687641` queued/in progress; PostgreSQL integration `52292687529` pending; Windows Electron `52292687480` pending. Do not mark this batch green until all relevant jobs conclude successfully.
- Product Smart Scan import currently requires the user to review and complete any missing required brand, volume and case-pack values before import. The current Liquor product API schema does not yet expose every Offline-only product field (e.g. barcode/stock opening fields); do not claim complete parity for those unsupported fields. Next: fix any CI failures, add route-level authorization tests for product scan, verify E2E scan/review/import without live Gemini by mocking the parser, then expand Cloud fields only alongside matching tenant-scoped backend support.
- Preserve Offline database isolation. Do not call local `/api/ai/parse-items-list` from Cloud and do not store Gemini credentials in browser, DB, or files.


### Product Smart Scan follow-up — 2026-12-28

- Follow-up commits after the initial product-scanner batch: `830714f` strips review-only `selected` metadata before calling the strict Cloud product-create API; `4a019b7` adds a route-level regression test proving a viewer is denied before Gemini is invoked; `31bc4cc` enables direct mobile rear-camera capture on the product scan file input.
- The product scanner unit tests and route authorization test are now present. Cloud Frontend run `52292943270` and Windows Electron run `52292943407` are pending for code head `31bc4ccd20bac7b1ca988687a490f9724fd6e4dd`; PostgreSQL integration run `52292895108` is pending for backend/test head `4a019b7d49ed137508267399234bca0416423119`. Earlier frontend attempts were cancelled by newer pushes; do not count cancelled runs as verification.
- Remaining parity gap is explicit: Cloud product data/API currently lacks some Offline-only master fields (notably separate bottle/case barcodes, opening stock and minimum-stock alert, plus any Offline fields not represented by the Liquor Cloud product schema). Add only with reviewed tenant-scoped schema/API support; do not simulate opening stock through product creation.


## Product UI not visible — deployment root-cause investigation (2026-12-28)

- User reported that Cloud Product Master/Smart Scan and migrated Liquor menus were not visible; the live UI still showed old menus.
- Verified canonical main source: `src/cloud/CloudApp.tsx` imports `CloudLiquorProducts` and, in the Wine Shop (`wine`) render branch, the `products` tab routes to `<CloudLiquorProducts tenantId={tenantId} shopId={shopId} canManage={canManage} canScan={canPurchase}/>`. The Liquor menu label resolver names this tab `Liquor Products`. Smart Scan button is conditional on `canScan`, which is set from the existing `canPurchase` role gate. Thus the main source contains the route and the control; user-visible absence was not evidence of a missing import.
- Confirmed Vercel project `billing-on-hands-cloud` is linked to the correct repository `devrupeshgadkhe/Repo_billingOnHands`, but its last Production deployment was still commit `ca17d6e` (scanner backend only), not the newer main commits containing the Cloud product UI. This stale Production deployment explains why the user's existing cloud URL still rendered old UI/menu labels. Do not confuse with the separate old `billing-on-hands-2-0` project, which is linked to scratch repo `Billing-On-Hands-2.0`.
- Created a non-production Vercel preview deployment for main commit `279a2684dfbb022056c165089f4585f746884449`: deployment ID `dpl_4v9Ujg1B66jev43MxRCU4j65fLBS`, URL `https://billing-on-hands-cloud-qsmlvftiy-rpgadkhe123-2119.vercel.app`. Build reached successful Vite transformation and frontend output, but final Vercel state was still BUILDING at the last check. Do not call it READY until get_deployment confirms.
- Existing CI on code commit `31bc4cc`: Windows Electron run `52292943407` succeeded; Cloud Frontend run `52292943270` failed and PostgreSQL integration run `52292895108` failed across PG15/16/17 because shared browser E2E tests used stale pre-Liquor-menu labels and selectors (Product Master, Returns, Purchase Inward, Reports). Updated `tests/e2e/cloud/returns.spec.ts` in commit `d7f5aa6` to use Liquor Products, Sales / Purchase Returns, Purchase Entry & Bills, Liquor Reports, assert Smart Scan is visible, and match current product-update notice. Rerun CI for this correction before considering it verified. Failures in E2E are real test failures; do not skip tests.
- Production deployment/alias promotion was intentionally not performed. User's prior safety constraints require explicit approval for production deploys. After preview READY and CI green, request/obtain explicit approval before promoting/deploying to the production alias. No DB, secrets, or production data changed during this investigation.


## Cloud menu migration progress — 2026-12-28

- Canonical work remains on `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `019ee45dd7253ebe25f4b6d9acb7ca4ac455241b`.
- Cloud general-business navigation now mirrors the Offline menu labels and routes: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. Stock adjustment is integrated under Godowns & Stock instead of a duplicate top-level general menu. Restaurant mode uses Menu Items.
- Cloud invoices are separately opened from Sales & POS and Purchase Bills. Product / Menu Master now supports search, barcode listing/creation/primary selection, and batch number/manufacture/expiry/price records using existing shop-scoped APIs. Godowns UI supports location listing/creation, atomic single-item transfers and movement history. Business Settings edits legal/trade profile, GSTIN, address, contact and invoice signature. User Access menu is visible to owner/manager; only owner can administer staff.
- Wine Shop navigation labels were aligned with Offline: Products / Brand Master, Suppliers, Stock Management, Purchase Entry & Bills, Wholesale Rates, Wholesale Sales, Counter Sales, Stock Ledger, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Some Offline Wine submenus still need distinct Cloud screens: Purchase Bills, Purchase Expenses & TCS, Sales Bills and Wholesale Parties. Current Stock Ledger/adjustment separation and reports filters need the next parity batch.
- Verified E2E corrections: menu label selectors now follow the Offline navigation; Service Centre invoice action uses an exact selector. Product form retains the Offline-compatible `Product name` label.
- Cloud Frontend Validation run `52310038212`: **SUCCESS**. PostgreSQL integration run `52310038244`: **SUCCESS** on PostgreSQL 15, 16 and 17, including Cloud browser workflow and desktop-to-cloud sync orchestration tests. Windows Electron run `52310038278` was pending at the time of this note; do not claim Electron passed until its final conclusion is checked.
- Vercel Production auto-build protection is configured on `billing-on-hands-cloud` using `scripts/vercel-production-gate.cjs`. Git-triggered Production builds are skipped unless the commit message contains `[deploy-production]`. No manual promotion/deployment was made after the gate. An earlier Git auto-deployment remains active: `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx`, commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`. The alias was not rolled back; ask before changing live production traffic.
- **Parity is not complete yet.** Remaining work includes distinct Wine Shop submenus above, full User Access permission matrix parity, richer Godown fields/edit/delete/multi-line transfer vouchers, complete Settings parity, and business-mode/device responsive acceptance. Do not deploy Production until these are implemented and verified, per the user's instruction. No production DB migration, destructive DB action or secret change was performed.


## Offline-to-Cloud menu migration — verified batch, 2026-12-28

- Canonical repository and branch: `devrupeshgadkhe/Repo_billingOnHands` / `main`. Latest verified UI/test commit: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c` (version-only automation may advance main afterward; inspect live HEAD before the next write).
- General Cloud menu navigation now mirrors the Offline labels and destinations: Dashboard, Items & Stock, Parties, Restaurant Tables, Job Cards & Repairs, Sales & POS, Godowns & Stock, Quotations, Delivery Challans, Purchase Bills, Offers & Schemes, Income & Expenses, Reports & GST, User Access and Settings. General Stock Adjustments are a sub-view under Godowns & Stock; the duplicate top-level Stock menu is hidden. Restaurant uses Menu Items. Owner/manager menu visibility remains role-gated; only Owner gets staff administration controls.
- Cloud Catalog supports search, product/menu CRUD, barcode listing/addition/primary selection, and batch manufacture/expiry/price records via existing shop-scoped APIs. Godowns UI includes location listing/creation, transfers, movement history and a Stock Adjustments sub-view. Cloud business profile updates legal/trade name, GSTIN, address, contact and invoice signature.
- Wine Shop Cloud navigation now has distinct destinations for Products / Brand Master, Suppliers, Purchase, Purchase Bills, Purchase Expenses & TCS, Stock Management, Wholesale Parties, Wholesale Rates, Wholesale Sales, Counter Sales, Sales Bills, Stock Ledger, Stock Adjustments, Sales / Purchase Returns, Daily Closing, Reports, User Access and Settings. Supplier and wholesale-party lists are separately filtered. Purchase/Sales Bills and Purchase Expenses/TCS are currently filtered report views; Stock Ledger is a read-only movement view, not yet a full editable bill-detail experience.
- Long sidebar navigation is scrollable on desktop and mobile, so lower Wine menus remain reachable. E2E tests cover general menu/catalog/barcode/batch/godown/profile flows and Wine menu destinations.
- Cloud Frontend Validation run `52313382644`: **SUCCESS** (TypeScript, builds, server bundles and Cloud browser E2E). PostgreSQL integration run `52313382654`: **SUCCESS** on PostgreSQL 15, 16 and 17, including browser and sync orchestration coverage.
- Windows Electron workflow `52313382821` was pending at the time of this note; check its final result before claiming desktop validation.
- Vercel Production gate remains configured on `billing-on-hands-cloud` via `scripts/vercel-production-gate.cjs`; production Git builds are skipped unless the commit message contains `[deploy-production]`. Latest Git pushes have only produced canceled Vercel builds, not a new READY Production deployment. Current active Production deployment is still `dpl_5AkXsyYxoJF3nedbCUjQVzK2RNgx` on commit `0dcd4e17d3aa0ef5642d1dd47fff0c1273679187`; the alias has not been rolled back.
- **Do not deploy yet.** Remaining parity includes full per-menu User Access permission matrix, complete Settings parity (email/backup/printer/updater distinction; device-local features should remain local), full bill-detail/edit/print actions for the new Wine bill views, and responsive acceptance across every business mode/device. No production database migration, destructive action or secret change was performed.


## Verified Cloud UI / Electron CI checkpoint — 2026-12-28 20:29 IST

- Canonical `main` before this docs commit: `b5607693813d3c6ad6a32b741702f3c2f070e20f`; previous source/UI commit under CI: `817ee51cd10e10a7d1aded637a7fb111f70a4a8c`; package version v1.1.397.
- Cloud Frontend Validation `52313382644`: SUCCESS. PostgreSQL Integration `52313382654`: SUCCESS on PostgreSQL 15/16/17. Windows Electron `52313382821`: SUCCESS (complete Windows build/release job).
- This CI is not exhaustive Offline-to-Cloud parity certification. Remaining: full User Access capability override UI; Wine Purchase/Sales bill detail/edit/print and Purchase Expenses & TCS workflow (current screens are report filters); Cloud Settings beyond business profile; Godown edit/delete and richer transfers; full responsive E2E for all business modes.
- Preserve the Vercel Production gate. No Production deploy/rollback, Supabase production migration/data mutation, destructive action or secret change was made. Release only after parity, expanded E2E and green CI plus explicit user authorization.
- Continue with least-privilege capability matrix, complete Wine workflows, Settings/Godown parity and Desktop/Tablet/Mobile tests. Liquor legal/excise/tax compliance needs source documents and qualified review; do not invent rates.


## Latest verified checkpoint — 2026-12-28 (Liquor Shop only)

- Canonical repository: devrupeshgadkhe/Repo_billingOnHands, branch main. Verified source commit: 61ca4787e366a58bc5729a60214dfc9e71103f0b.
- Current user scope: pause the other six business modes; finish Wine/Liquor Shop Cloud parity first. Preserve the Offline Liquor screens/workflows as the source of truth.
- Cloud Frontend Validation run 52331024755: SUCCESS. Includes TypeScript, Cloud API/unit tests, local+Cloud production builds, Vercel/server bundles, Offline Liquor clean-install acceptance and Cloud browser E2E.
- Cloud Authentication PostgreSQL Integration run 52331024749: SUCCESS on PostgreSQL 15, 16 and 17, including schema/RLS/concurrency and Cloud browser business-flow tests.
- Windows Electron workflow run 52331024716 for this commit: PENDING at last check. An older Electron workflow run 52330479635 was still in progress; do not claim Windows CI green for 61ca until the run completes.
- Added separate Sales and Purchases Cloud workspaces; Wine Shop retains its distinct Purchase menu. Smart Scan E2E now runs a second extraction using Scan Again before loading the reviewed result into the purchase draft; no automatic posting.
- Added tenant/shop-scoped Liquor bill reads and Cloud list/detail/print views for Purchase Bills, Purchase Expenses & TCS and Sales Bills. This does NOT yet include posted-document edit/cancel/reversal. Do not call these workflows fully migrated.
- Remaining Liquor parity work includes full purchase/sales bill lifecycle, expense/TCS standalone workflows, rate-card CRUD/history, supplier/wholesale-party parity, stock/godown/adjustment parity, all Offline reports/exports, complete settings/receipt print behavior, detailed Munimji task/domain coverage, Smart Scan save/re-analysis acceptance beyond purchase draft, and full Desktop/Tablet/Mobile journeys.
- Munimji remains authenticated and shop-scoped, uses server-side Gemini, supports Marathi/Hindi/English, voice typing/output, business context and role-safe navigation. It is currently read-only except navigation; it must never claim that a transaction was saved.
- No Production deployment/rollback, production Supabase migration/data mutation, destructive action, or secret change. Keep the Vercel Production gate and require explicit release approval after all Liquor parity gates pass.
