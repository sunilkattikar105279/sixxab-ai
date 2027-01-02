// The catalogues of the six supply platforms: SIXXAB Energy, Labs, Freight, Skills, Kitchens and Junction. Fixed monthly plans only, sold by
// SIXXAB itself. Prices are proposals in rupees for the owner to confirm. English, Hindi, Marathi; a native speaker still has to read them.
import type { CatalogItem, Words3 } from './local-catalog.js';

const MONTHS = 12;
const plan = (id: string, price: number, name: Words3, about: Words3): CatalogItem => ({ id, price, unit: 'month', max: MONTHS, name, about });
const shop = (id: string, name: string, roles: { id: string; name: Words3 }[], items: CatalogItem[]) => ({ region: 'in', name: `SIXXAB ${name}`, path: `/${id}/shop`, roles, items });

export const SUPPLY_SHOPS = {
  energy: shop('energy', 'Energy', [
    { id: 'home', name: ['Home', 'घर', 'घर'] },
    { id: 'society', name: ['Housing society', 'हाउसिंग सोसायटी', 'गृहनिर्माण सोसायटी'] },
    { id: 'factory', name: ['Factory or shop', 'फ़ैक्टरी या दुकान', 'कारखाना किंवा दुकान'] },
    { id: 'charging_site', name: ['Charging site or fleet', 'चार्जिंग साइट या फ़्लीट', 'चार्जिंग साइट किंवा फ्लीट'] },
    { id: 'installer', name: ['Installer', 'इंस्टॉलर', 'इन्स्टॉलर'] },
    { id: 'supplier', name: ['Charger, vehicle or battery supplier', 'चार्जर, वाहन या बैटरी सप्लायर', 'चार्जर, वाहन किंवा बॅटरी पुरवठादार'] },
  ], [
    plan('society-solar', 1_499, ['Society solar desk', 'सोसायटी सोलर डेस्क', 'सोसायटी सोलर डेस्क'], ['Quotes compared on one page for your committee, with the payback worked out', 'समिति के लिए एक पेज पर कोटेशन की तुलना, वसूली के हिसाब के साथ', 'समितीसाठी एका पानावर कोटेशनची तुलना, वसुलीच्या हिशेबासह']),
    plan('factory-power', 3_999, ['Factory power desk', 'फ़ैक्टरी बिजली डेस्क', 'कारखाना वीज डेस्क'], ['Solar, battery and charging plans from your bills, with suppliers lined up', 'आपके बिल से सोलर, बैटरी और चार्जिंग का प्लान, सप्लायर के साथ', 'तुमच्या बिलांवरून सोलर, बॅटरी आणि चार्जिंगची योजना, पुरवठादारांसह']),
    plan('charging-site', 3_999, ['Charging site desk', 'चार्जिंग साइट डेस्क', 'चार्जिंग साइट डेस्क'], ['Load check list, charger quotes and daily use tracked for one site', 'एक साइट के लिए लोड सूची, चार्जर कोटेशन और रोज़ का उपयोग', 'एका साइटसाठी लोड यादी, चार्जर कोटेशन आणि रोजचा वापर']),
    plan('installer-desk', 2_999, ['Installer desk', 'इंस्टॉलर डेस्क', 'इन्स्टॉलर डेस्क'], ['Site visits, quotes and follow-ups drafted for you to approve', 'साइट विज़िट, कोटेशन और फ़ॉलो-अप के मसौदे, मंज़ूरी आपकी', 'साइट भेटी, कोटेशन आणि फॉलो-अपचे मसुदे, मंजुरी तुमची']),
    plan('energy-campaign', 4_999, ['Local solar campaign', 'स्थानीय सोलर प्रचार', 'स्थानिक सोलर प्रचार'], ['A checked campaign each month, with replies drafted for you. Ad spend is separate', 'हर महीने जाँचा हुआ प्रचार, जवाबों के मसौदे के साथ। विज्ञापन खर्च अलग', 'दर महिन्याला तपासलेला प्रचार, उत्तरांच्या मसुद्यांसह. जाहिरात खर्च वेगळा']),
    plan('supplier-listing', 1_999, ['Charger, vehicle or battery listing', 'चार्जर, वाहन या बैटरी लिस्टिंग', 'चार्जर, वाहन किंवा बॅटरी नोंद'], ['Shown beside matching requests once your papers are checked', 'कागज़ जाँचने के बाद मेल खाते अनुरोधों के साथ दिखेगी', 'कागदपत्रे तपासल्यावर जुळणाऱ्या विनंत्यांसोबत दिसेल']),
  ]),
  labs: shop('labs', 'Labs', [
    { id: 'lab', name: ['Diagnostic lab', 'डायग्नोस्टिक लैब', 'डायग्नोस्टिक लॅब'] },
    { id: 'hospital_lab', name: ['Hospital lab', 'अस्पताल की लैब', 'रुग्णालयाची लॅब'] },
    { id: 'equipment', name: ['Equipment or reagent firm', 'उपकरण या रीएजेंट कंपनी', 'उपकरण किंवा रीएजंट कंपनी'] },
    { id: 'software', name: ['Lab software firm', 'लैब सॉफ़्टवेयर कंपनी', 'लॅब सॉफ्टवेअर कंपनी'] },
    { id: 'collection', name: ['Sample transport firm', 'सैंपल परिवहन कंपनी', 'नमुना वाहतूक कंपनी'] },
  ], [
    plan('lab-desk', 2_999, ['Lab buying desk', 'लैब ख़रीद डेस्क', 'लॅब खरेदी डेस्क'], ['Equipment and reagent quotes compared, with service dates remembered', 'उपकरण और रीएजेंट कोटेशन की तुलना, सर्विस की तारीख़ याद रखी जाती है', 'उपकरण आणि रीएजंट कोटेशनची तुलना, सर्व्हिसच्या तारखा लक्षात ठेवल्या जातात']),
    plan('lab-papers', 4_999, ['Accreditation paperwork desk', 'मान्यता कागज़ी डेस्क', 'मान्यता कागदपत्र डेस्क'], ['Checklists, calibration reminders and document drafts. The accrediting body decides', 'चेकलिस्ट, कैलिब्रेशन रिमाइंडर और दस्तावेज़ के मसौदे। फ़ैसला मान्यता संस्था का', 'चेकलिस्ट, कॅलिब्रेशन स्मरणपत्रे आणि कागदपत्रांचे मसुदे. निर्णय मान्यता संस्थेचा']),
    plan('equipment-desk', 4_999, ['Equipment seller desk', 'उपकरण विक्रेता डेस्क', 'उपकरण विक्रेता डेस्क'], ['Answer lab requests, track quotes and plan service visits', 'लैब के अनुरोधों का जवाब, कोटेशन पर नज़र और सर्विस विज़िट की योजना', 'लॅबच्या विनंत्यांना उत्तर, कोटेशनवर लक्ष आणि सर्व्हिस भेटींचे नियोजन']),
    plan('labs-campaign', 6_999, ['Campaign to labs', 'लैब के लिए प्रचार', 'लॅबसाठी प्रचार'], ['Adverts and emails to lab owners, checked before they run. Never to patients. Ad spend is separate', 'लैब मालिकों के लिए जाँचे हुए विज्ञापन और ईमेल। मरीज़ों को कभी नहीं। विज्ञापन खर्च अलग', 'लॅब मालकांसाठी तपासलेल्या जाहिराती आणि ईमेल. रुग्णांना कधीच नाही. जाहिरात खर्च वेगळा']),
    plan('software-listing', 1_999, ['Lab software listing', 'लैब सॉफ़्टवेयर लिस्टिंग', 'लॅब सॉफ्टवेअर नोंद'], ['Compared on features, price and data terms', 'सुविधा, कीमत और डेटा शर्तों पर तुलना', 'सुविधा, किंमत आणि डेटा अटींवर तुलना']),
    plan('transport-listing', 1_999, ['Sample transport listing', 'सैंपल परिवहन लिस्टिंग', 'नमुना वाहतूक नोंद'], ['Shown to labs in the towns you cover', 'आपके शहरों की लैब को दिखेगी', 'तुमच्या शहरांतील लॅबना दिसेल']),
  ]),
  freight: shop('freight', 'Freight', [
    { id: 'shipper', name: ['Shipper: maker, seller or farm', 'माल भेजने वाला: निर्माता, विक्रेता या किसान', 'माल पाठवणारा: उत्पादक, विक्रेता किंवा शेतकरी'] },
    { id: 'transporter', name: ['Transporter', 'ट्रांसपोर्टर', 'वाहतूकदार'] },
    { id: 'warehouse', name: ['Warehouse', 'गोदाम', 'गोदाम'] },
    { id: 'cold_chain', name: ['Cold-chain firm', 'कोल्ड चेन कंपनी', 'कोल्ड चेन कंपनी'] },
  ], [
    plan('shipper-desk', 2_499, ['Shipper desk', 'माल भेजने वालों का डेस्क', 'माल पाठवणाऱ्यांचा डेस्क'], ['Your routes, rates and quotes in one place, checked against averages', 'आपके रूट, दरें और कोटेशन एक जगह, औसत से मिलान के साथ', 'तुमचे मार्ग, दर आणि कोटेशन एका ठिकाणी, सरासरीशी तुलनेसह']),
    plan('yearly-tender', 9_999, ['Yearly rate desk', 'सालाना दर डेस्क', 'वार्षिक दर डेस्क'], ['We prepare a rate request for your routes and line up the answers', 'आपके रूट के लिए दर अनुरोध तैयार करते हैं और जवाबों की तुलना करते हैं', 'तुमच्या मार्गांसाठी दर विनंती तयार करतो आणि उत्तरांची तुलना करतो']),
    plan('cold-desk', 4_999, ['Cold chain desk', 'कोल्ड चेन डेस्क', 'कोल्ड चेन डेस्क'], ['Routes, temperature records and carrier papers for chilled goods', 'ठंडे माल के रूट, तापमान रिकॉर्ड और ट्रांसपोर्टर के कागज़', 'थंड मालाचे मार्ग, तापमान नोंदी आणि वाहतूकदाराची कागदपत्रे']),
    plan('transporter-desk', 2_999, ['Transporter desk', 'ट्रांसपोर्टर डेस्क', 'वाहतूकदार डेस्क'], ['Quotes, paper dates and payment reminders drafted for you', 'कोटेशन, कागज़ की तारीख़ें और भुगतान रिमाइंडर के मसौदे', 'कोटेशन, कागदपत्रांच्या तारखा आणि पेमेंट स्मरणपत्रांचे मसुदे']),
    plan('warehouse-listing', 1_999, ['Warehouse listing', 'गोदाम लिस्टिंग', 'गोदाम नोंद'], ['Free space shown to shippers near you once your papers are checked', 'कागज़ जाँचने के बाद खाली जगह पास के ग्राहकों को दिखेगी', 'कागदपत्रे तपासल्यावर रिकामी जागा जवळच्या ग्राहकांना दिसेल']),
    plan('freight-campaign', 4_999, ['Transport campaign', 'परिवहन प्रचार', 'वाहतूक प्रचार'], ['A checked campaign each month for your routes. Ad spend is separate', 'आपके रूट के लिए हर महीने जाँचा हुआ प्रचार। विज्ञापन खर्च अलग', 'तुमच्या मार्गांसाठी दर महिन्याला तपासलेला प्रचार. जाहिरात खर्च वेगळा']),
  ]),
  skills: shop('skills', 'Skills', [
    { id: 'employer', name: ['Employer', 'नियोक्ता', 'नियोक्ता'] },
    { id: 'college', name: ['College or school', 'कॉलेज या स्कूल', 'महाविद्यालय किंवा शाळा'] },
    { id: 'training_firm', name: ['Training firm', 'ट्रेनिंग कंपनी', 'प्रशिक्षण संस्था'] },
    { id: 'trainer', name: ['Trainer', 'ट्रेनर', 'प्रशिक्षक'] },
    { id: 'learning_tool', name: ['Learning software firm', 'लर्निंग सॉफ़्टवेयर कंपनी', 'शिक्षण सॉफ्टवेअर कंपनी'] },
  ], [
    plan('trainer-listing', 999, ['Trainer listing', 'ट्रेनर लिस्टिंग', 'प्रशिक्षक नोंद'], ['Your subjects, certificates and dates, shown to employers', 'आपके विषय, सर्टिफ़िकेट और तारीख़ें, नियोक्ताओं को दिखेंगी', 'तुमचे विषय, प्रमाणपत्रे आणि तारखा, नियोक्त्यांना दिसतील']),
    plan('training-desk', 2_999, ['Training firm desk', 'ट्रेनिंग कंपनी डेस्क', 'प्रशिक्षण संस्था डेस्क'], ['Enquiries, batches and attendance, with replies drafted for you', 'पूछताछ, बैच और हाज़िरी, जवाबों के मसौदे के साथ', 'चौकशी, बॅच आणि हजेरी, उत्तरांच्या मसुद्यांसह']),
    plan('batch-campaign', 4_999, ['Batch campaign', 'बैच प्रचार', 'बॅच प्रचार'], ['Honest adverts for one open batch a month. Ad spend is separate', 'हर महीने एक खुले बैच के ईमानदार विज्ञापन। विज्ञापन खर्च अलग', 'दर महिन्याला एका खुल्या बॅचच्या प्रामाणिक जाहिराती. जाहिरात खर्च वेगळा']),
    plan('employer-desk', 7_999, ['Employer training desk', 'नियोक्ता ट्रेनिंग डेस्क', 'नियोक्ता प्रशिक्षण डेस्क'], ['Skill gaps listed, trainers compared, people tested before and after', 'हुनर की कमी की सूची, ट्रेनर की तुलना, पहले और बाद में जाँच', 'कौशल्यातील कमतरतेची यादी, प्रशिक्षकांची तुलना, आधी आणि नंतर चाचणी']),
    plan('college-desk', 4_999, ['College skills desk', 'कॉलेज स्किल डेस्क', 'महाविद्यालय कौशल्य डेस्क'], ['Short courses planned with local employers for your students', 'आपके छात्रों के लिए स्थानीय नियोक्ताओं के साथ छोटे कोर्स', 'तुमच्या विद्यार्थ्यांसाठी स्थानिक नियोक्त्यांसह छोटे कोर्स']),
    plan('tool-listing', 1_999, ['Learning tool listing', 'लर्निंग टूल लिस्टिंग', 'शिक्षण साधन नोंद'], ['Compared on features, price and data terms', 'सुविधा, कीमत और डेटा शर्तों पर तुलना', 'सुविधा, किंमत आणि डेटा अटींवर तुलना']),
  ]),
  kitchens: shop('kitchens', 'Kitchens', [
    { id: 'kitchen', name: ['Cloud kitchen or canteen', 'क्लाउड किचन या कैंटीन', 'क्लाउड किचन किंवा कँटीन'] },
    { id: 'home_chef', name: ['Home chef', 'होम शेफ़', 'होम शेफ'] },
    { id: 'landlord', name: ['Kitchen space owner', 'किचन की जगह का मालिक', 'किचन जागेचा मालक'] },
    { id: 'equipment', name: ['Equipment firm', 'उपकरण कंपनी', 'उपकरण कंपनी'] },
    { id: 'ingredients', name: ['Ingredient seller', 'सामग्री विक्रेता', 'साहित्य विक्रेता'] },
    { id: 'packaging', name: ['Packaging firm', 'पैकेजिंग कंपनी', 'पॅकेजिंग कंपनी'] },
  ], [
    plan('kitchen-desk', 1_999, ['Kitchen desk', 'किचन डेस्क', 'किचन डेस्क'], ['Profit for each dish, supplier orders and licence dates in one place', 'हर डिश का मुनाफ़ा, सप्लायर ऑर्डर और लाइसेंस की तारीख़ें एक जगह', 'प्रत्येक पदार्थाचा नफा, पुरवठादार ऑर्डर आणि परवान्याच्या तारखा एका ठिकाणी']),
    plan('new-kitchen', 4_999, ['New kitchen planner', 'नया किचन प्लानर', 'नवीन किचन नियोजक'], ['Space, equipment and licence steps for a kitchen you want to open', 'खोलने वाले किचन के लिए जगह, उपकरण और लाइसेंस के कदम', 'सुरू करायच्या किचनसाठी जागा, उपकरणे आणि परवान्याची पावले']),
    plan('menu-campaign', 4_999, ['Menu campaign', 'मेन्यू प्रचार', 'मेनू प्रचार'], ['A checked campaign each month for your menu. Ad spend is separate', 'आपके मेन्यू के लिए हर महीने जाँचा हुआ प्रचार। विज्ञापन खर्च अलग', 'तुमच्या मेनूसाठी दर महिन्याला तपासलेला प्रचार. जाहिरात खर्च वेगळा']),
    plan('space-listing', 1_999, ['Kitchen space listing', 'किचन जगह लिस्टिंग', 'किचन जागा नोंद'], ['Your kitchen shown to people looking in that area', 'उस इलाक़े में खोजने वालों को आपका किचन दिखेगा', 'त्या भागात शोधणाऱ्यांना तुमचे किचन दिसेल']),
    plan('kit-seller', 3_999, ['Equipment seller desk', 'उपकरण विक्रेता डेस्क', 'उपकरण विक्रेता डेस्क'], ['Answer requests, track quotes and plan service visits', 'अनुरोधों का जवाब, कोटेशन पर नज़र और सर्विस विज़िट की योजना', 'विनंत्यांना उत्तर, कोटेशनवर लक्ष आणि सर्व्हिस भेटींचे नियोजन']),
    plan('food-supplier', 2_999, ['Ingredient and packaging desk', 'सामग्री और पैकेजिंग डेस्क', 'साहित्य आणि पॅकेजिंग डेस्क'], ['Repeat orders, samples and payment reminders for suppliers', 'सप्लायर के लिए दोबारा ऑर्डर, नमूने और भुगतान रिमाइंडर', 'पुरवठादारांसाठी पुन्हा ऑर्डर, नमुने आणि पेमेंट स्मरणपत्रे']),
  ]),
  junction: shop('junction', 'Junction', [
    { id: 'project_owner', name: ['Business with a project', 'प्रोजेक्ट वाला व्यवसाय', 'प्रकल्प असलेला व्यवसाय'] },
    { id: 'developer', name: ['Developer or industrial park', 'डेवलपर या औद्योगिक पार्क', 'विकासक किंवा औद्योगिक पार्क'] },
    { id: 'partner', name: ['Supplier or contractor', 'सप्लायर या ठेकेदार', 'पुरवठादार किंवा कंत्राटदार'] },
    { id: 'association', name: ['Industry association', 'उद्योग संघ', 'उद्योग संघटना'] },
  ], [
    plan('project-desk', 9_999, ['Project desk', 'प्रोजेक्ट डेस्क', 'प्रकल्प डेस्क'], ['One plan split into parts, with quotes, dates and next steps', 'एक प्लान हिस्सों में, कोटेशन, तारीख़ें और अगले कदम के साथ', 'एक योजना भागांत, कोटेशन, तारखा आणि पुढील पावलांसह']),
    plan('partner-search', 14_999, ['Partner search', 'साझेदार खोज', 'भागीदार शोध'], ['We look for suppliers for each part of your plan. No number is promised', 'आपके प्लान के हर हिस्से के लिए सप्लायर की खोज। संख्या का वादा नहीं', 'तुमच्या योजनेच्या प्रत्येक भागासाठी पुरवठादार शोध. संख्येचे वचन नाही']),
    plan('sites-desk', 24_999, ['Many-site desk', 'कई साइट डेस्क', 'अनेक साइट डेस्क'], ['The same plan repeated across up to ten sites', 'एक ही प्लान दस साइट तक', 'एकच योजना दहा साइटपर्यंत']),
    plan('park-desk', 19_999, ['Industrial park desk', 'औद्योगिक पार्क डेस्क', 'औद्योगिक पार्क डेस्क'], ['Shared power, transport and training requests from your tenants', 'किराएदारों के साझा बिजली, परिवहन और ट्रेनिंग अनुरोध', 'भाडेकरूंच्या सामाईक वीज, वाहतूक आणि प्रशिक्षण विनंत्या']),
    plan('partner-listing', 1_999, ['Partner listing', 'साझेदार लिस्टिंग', 'भागीदार नोंद'], ['Shown for the parts of a plan you can do, once your papers are checked', 'कागज़ जाँचने के बाद आपके काम वाले हिस्सों में दिखेगी', 'कागदपत्रे तपासल्यावर तुमच्या कामाच्या भागांत दिसेल']),
    plan('project-campaign', 6_999, ['Project campaign', 'प्रोजेक्ट प्रचार', 'प्रकल्प प्रचार'], ['A checked campaign each month for your project. Ad spend is separate', 'आपके प्रोजेक्ट के लिए हर महीने जाँचा हुआ प्रचार। विज्ञापन खर्च अलग', 'तुमच्या प्रकल्पासाठी दर महिन्याला तपासलेला प्रचार. जाहिरात खर्च वेगळा']),
  ]),
};
