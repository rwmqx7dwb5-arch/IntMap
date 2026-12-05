/* ============================================================================
 *  IntMap · Reference data tables  (#R162)
 * ----------------------------------------------------------------------------
 *  Two pure reference tables moved verbatim out of index.html:
 *    • dashCards    — the built-in dashboard cards (DEFAULT_DASH_CARDS + its _dc helper)
 *    • dataSources  — the attribution / data-source registry shown in the Sources modal
 *  Editing a data source here must still keep the attribution + terms text accurate.
 * ========================================================================== */
import { IntMapLang } from './lang-registry.js';
export const IntMapRefData = (function(){
  const _dc=(id,cat,type,lng,lat,en,jp,ben,bjp,wiki,badge)=>({id,cat,type,loc:[lng,lat],img:'',badge:badge||'',title:{en,jp},body:{en:ben,jp:bjp},wiki:wiki?{en:'https://en.wikipedia.org/wiki/'+wiki,jp:'https://ja.wikipedia.org/wiki/'+wiki}:null});
  const DEFAULT_DASH_CARDS=[
    _dc('d-ramstein','mil','mil',7.6,49.44,'Ramstein Air Base','ラムシュタイン空軍基地','Largest US Air Force base in Europe and USAFE/NATO air command hub.','在欧米空軍とNATO航空作戦の中枢。','Ramstein_Air_Base','USAF'),
    _dc('d-diego','mil','mil',72.41,-7.31,'Diego Garcia','ディエゴガルシア','Strategic US-UK naval & air base in the central Indian Ocean.','インド洋中央の米英の戦略拠点。','Diego_Garcia','US/UK'),
    _dc('d-humphreys','mil','mil',127.02,36.96,'Camp Humphreys','キャンプ・ハンフリーズ','Largest overseas US military base, anchoring deterrence on the Korean Peninsula.','米軍最大の海外基地。朝鮮半島の抑止の要。','Camp_Humphreys','USFK'),
    _dc('d-kaliningrad','mil','mil',20.51,54.71,'Kaliningrad','カリーニングラード','Russian exclave bristling with A2/AD systems between Poland and Lithuania.','A2/AD能力を集中させたロシアの飛び地。','Kaliningrad','RU'),
    _dc('d-pearl','mil','mil',-157.96,21.36,'Pearl Harbor','真珠湾','Headquarters of the US Pacific Fleet.','米太平洋艦隊の母港。','Pearl_Harbor','USN'),
    _dc('d-guam','mil','mil',144.92,13.58,'Andersen AFB, Guam','アンダーセン空軍基地','Forward US bomber & power-projection hub on the 2nd island chain.','第二列島線の米爆撃機・戦力投射拠点。','Andersen_Air_Force_Base','USAF'),
    _dc('d-sevastopol','mil','mil',33.53,44.62,'Sevastopol','セヴァストポリ','Home of Russia’s Black Sea Fleet in contested Crimea.','ロシア黒海艦隊の母港（クリミア）。','Sevastopol','RU Navy'),
    _dc('d-tartus','mil','maritime',35.88,34.9,'Tartus Naval Base','タルトゥース海軍基地','Russia’s only Mediterranean naval facility.','ロシア唯一の地中海海軍拠点。','Tartus','RU Navy'),
    _dc('d-incirlik','mil','mil',35.43,37.0,'İncirlik Air Base','インジルリク空軍基地','NATO air base in Türkiye hosting US nuclear-capable forces.','米核戦力も展開するトルコのNATO基地。','Incirlik_Air_Base','NATO'),
    _dc('d-thule','mil','space',-68.7,76.53,'Pituffik (Thule)','ピツフィク基地','Northernmost US base; missile-warning & space surveillance radar.','米最北の基地。ミサイル警戒・宇宙監視。','Pituffik_Space_Base','USSF'),
    _dc('d-severomorsk','mil','mil',33.42,69.07,'Severomorsk','セヴェロモルスク','Headquarters of Russia’s Northern Fleet and SSBN bastion.','ロシア北方艦隊・SSBNの拠点。','Severomorsk','RU Navy'),
    _dc('d-siachen','mil','mil',77.0,35.3,'Siachen Glacier','シアチェン氷河','World’s highest militarised zone, contested by India & Pakistan.','印パが対峙する世界最高所の軍事地帯。','Siachen_Glacier','Disputed'),
    _dc('d-fierycross','mil','maritime',112.89,9.55,'Fiery Cross Reef','永暑礁','Militarised Chinese artificial island in the Spratlys.','南沙諸島の中国の人工島・軍事拠点。','Fiery_Cross_Reef','PLA'),
    _dc('d-svalbard','geo','geo',15.6,78.22,'Svalbard','スヴァールバル','Arctic archipelago under a unique demilitarised treaty regime.','独特の非武装条約下にある北極の群島。','Svalbard','Arctic'),
    _dc('d-svm','tech','tech',-122.08,37.39,'Silicon Valley','シリコンバレー','Global epicenter of semiconductors, software and venture capital.','半導体・ソフト・VCの世界的中心地。','Silicon_Valley','Tech'),
    _dc('d-hsinchu','tech','tech',120.99,24.78,'Hsinchu Science Park','新竹サイエンスパーク','Heart of Taiwan’s chip industry — home of TSMC fabs.','台湾半導体の中心。TSMCの拠点。','Hsinchu_Science_Park','Semis'),
    _dc('d-shenzhen','tech','tech',114.06,22.54,'Shenzhen','深セン','China’s hardware & electronics manufacturing powerhouse.','中国のハードウェア製造の中枢。','Shenzhen','Tech'),
    _dc('d-bangalore','tech','tech',77.59,12.97,'Bengaluru','ベンガルール','India’s IT & software services capital.','インドのIT・ソフト産業の中心。','Bangalore','IT'),
    _dc('d-ftmeade','tech','tech',-76.77,39.11,'Fort Meade (NSA)','フォート・ミード（NSA）','US National Security Agency & Cyber Command headquarters.','米NSA・サイバー軍の本拠地。','Fort_Meade','SIGINT'),
    _dc('d-zgc','tech','tech',116.31,39.98,'Zhongguancun','中関村','Beijing’s “Silicon Valley” tech district.','北京のハイテク集積地。','Zhongguancun','Tech'),
    _dc('d-cern','tech','tech',6.05,46.23,'CERN','CERN','World’s largest particle-physics laboratory (LHC).','世界最大の素粒子物理研究所（LHC）。','CERN','Science'),
    _dc('d-pinegap','tech','space',133.74,-23.8,'Pine Gap','パインギャップ','US-Australia satellite intelligence ground station.','米豪の衛星情報地上局。','Pine_Gap','Intel'),
    _dc('d-canaveral','tech','space',-80.6,28.49,'Cape Canaveral','ケープカナベラル','Primary US east-coast spaceport.','米東海岸の主要宇宙基地。','Cape_Canaveral_Space_Force_Station','Space'),
    _dc('d-baikonur','tech','space',63.34,45.92,'Baikonur Cosmodrome','バイコヌール宇宙基地','World’s oldest & largest operational spaceport (Russia/Kazakhstan).','世界最古・最大の運用中の宇宙基地。','Baikonur_Cosmodrome','Space'),
    _dc('d-jiuquan','tech','space',100.29,40.96,'Jiuquan','酒泉衛星発射センター','China’s crewed-spaceflight launch center.','中国の有人宇宙飛行の発射拠点。','Jiuquan_Satellite_Launch_Center','Space'),
    _dc('d-kourou','tech','space',-52.77,5.24,'Guiana Space Center','ギアナ宇宙センター','Europe’s spaceport near the equator (Kourou).','赤道近くの欧州の宇宙基地（クールー）。','Guiana_Space_Center','ESA'),
    _dc('d-vandenberg','tech','space',-120.6,34.74,'Vandenberg SFB','ヴァンデンバーグ','US polar-orbit launches & missile testing.','米の極軌道打上げ・ミサイル試験。','Vandenberg_Space_Force_Base','USSF'),
    _dc('d-tanegashima','tech','space',130.97,30.39,'Tanegashima','種子島宇宙センター','Japan’s main rocket launch site.','日本の主要ロケット発射場。','Tanegashima_Space_Center','JAXA'),
    _dc('d-sriharikota','tech','space',80.23,13.72,'Satish Dhawan (Sriharikota)','サティシュ・ダワン','India’s spaceport (ISRO).','インドの宇宙基地（ISRO）。','Satish_Dhawan_Space_Center','ISRO'),
    _dc('d-hormuz','maritime','choke',56.3,26.57,'Strait of Hormuz','ホルムズ海峡','~20% of global oil passes this 33 km-wide chokepoint.','世界石油の約2割が通る要衝。','Strait_of_Hormuz','Chokepoint'),
    _dc('d-malacca','maritime','choke',100.4,2.5,'Strait of Malacca','マラッカ海峡','Vital Asia–Europe shipping lane; ~25% of traded goods.','アジア欧州を結ぶ最重要航路。','Strait_of_Malacca','Chokepoint'),
    _dc('d-suez','maritime','choke',32.35,30.6,'Suez Canal','スエズ運河','Egypt’s canal linking the Mediterranean and Red Sea.','地中海と紅海を結ぶ運河。','Suez_Canal','Chokepoint'),
    _dc('d-panama','maritime','choke',-79.7,9.1,'Panama Canal','パナマ運河','Atlantic–Pacific shortcut; drought-sensitive.','大西洋と太平洋を結ぶ運河。','Panama_Canal','Chokepoint'),
    _dc('d-babmandeb','maritime','choke',43.35,12.6,'Bab-el-Mandeb','バブ・エル・マンデブ海峡','Red Sea gateway flanked by Yemen & the Horn of Africa.','紅海の玄関口。','Bab-el-Mandeb','Chokepoint'),
    _dc('d-bosphorus','maritime','choke',29.0,41.1,'Bosphorus','ボスポラス海峡','Türkiye’s strait controlling Black Sea access.','黒海への出入りを制御する海峡。','Bosporus','Chokepoint'),
    _dc('d-shanghaiport','maritime','maritime',121.8,30.6,'Port of Shanghai','上海港','World’s busiest container port.','世界最大のコンテナ港。','Port_of_Shanghai','Port'),
    _dc('d-singaporeport','maritime','maritime',103.8,1.26,'Port of Singapore','シンガポール港','Premier global transshipment hub.','世界有数の中継貿易港。','Port_of_Singapore','Port'),
    _dc('d-rotterdam','maritime','maritime',4.4,51.95,'Port of Rotterdam','ロッテルダム港','Europe’s largest seaport.','欧州最大の港湾。','Port_of_Rotterdam','Port'),
    _dc('d-gwadar','maritime','maritime',62.32,25.12,'Gwadar Port','グワダル港','China-backed deep-water port on the Arabian Sea (CPEC).','中国支援のアラビア海深水港（CPEC）。','Gwadar_Port','BRI'),
    _dc('d-hambantota','maritime','maritime',81.1,6.12,'Hambantota Port','ハンバントタ港','Sri Lankan port leased to China for 99 years.','中国に99年租借されたスリランカの港。','Port_of_Hambantota','BRI'),
    _dc('d-djibouti','maritime','maritime',43.15,11.6,'Djibouti','ジブチ','Hosts US, French, Japanese & Chinese bases at a key chokepoint.','米仏日中の基地が集まる要衝。','Djibouti','Bases'),
    _dc('d-ghawar','geo','energy',49.3,25.4,'Ghawar Oil Field','ガワール油田','World’s largest conventional oil field (Saudi Arabia).','世界最大の在来型油田。','Ghawar_Field','Oil'),
    _dc('d-rastanura','geo','energy',50.16,26.64,'Ras Tanura','ラスタヌラ','One of the world’s largest oil-export terminals.','世界最大級の石油積出港。','Ras_Tanura','Oil'),
    _dc('d-nordstream','geo','energy',13.6,54.1,'Nord Stream landfall','ノルドストリーム','Baltic gas-pipeline landfall near Greifswald.','バルト海ガスパイプラインの陸揚げ地。','Nord_Stream','Gas'),
    _dc('d-powerofsiberia','geo','energy',127.5,50.27,'Power of Siberia','シベリアの力','Major Russia→China natural-gas pipeline.','ロシアから中国への大型ガス管。','Power_of_Siberia','Gas'),
    _dc('d-threegorges','geo','energy',111.0,30.82,'Three Gorges Dam','三峡ダム','World’s largest hydroelectric power station.','世界最大の水力発電ダム。','Three_Gorges_Dam','Hydro'),
    _dc('d-druzhba','geo','energy',29.2,52.05,'Druzhba Pipeline','ドルジバ・パイプライン','One of the world’s longest oil pipelines (Mozyr hub).','世界最長級の石油パイプライン。','Druzhba_pipeline','Oil'),
    _dc('d-taiwanstrait','geo','choke',119.6,24.4,'Taiwan Strait','台湾海峡','Flashpoint waterway between Taiwan and mainland China.','台湾と中国本土の間の緊張海域。','Taiwan_Strait','Flashpoint'),
    _dc('d-bagram','mil','mil',69.26,34.95,'Bagram Airfield','バグラム飛行場','Former principal US base in Afghanistan.','旧・在アフガニスタン米軍主要基地。','Bagram_Airfield','Former US'),
    _dc('d-guantanamo','mil','mil',-75.1,19.9,'Guantánamo Bay','グアンタナモ湾','US naval base & detention facility in Cuba.','キューバの米海軍基地・収容施設。','Guantanamo_Bay_Naval_Base','USN'),
    _dc('d-doha','tech','hub',51.53,25.29,'Doha (Al Udeid)','ドーハ（アル・ウデイド）','Qatar hub hosting the largest US base in the Middle East.','中東最大の米軍基地を擁する拠点。','Al_Udeid_Air_Base','CENTCOM'),
    _dc('d-novo','geo','geo',62.0,74.0,'Novaya Zemlya','ノヴァヤゼムリャ','Russian Arctic nuclear-test archipelago.','ロシア北極の核実験群島。','Novaya_Zemlya','Nuclear'),
    /* ===== +40 world military bases (#R7) — US, Russia, China, Europe, India & allies ===== */
    _dc('d-norfolk','mil','maritime',-76.33,36.95,'Naval Station Norfolk','ノーフォーク海軍基地','World’s largest naval base; home of the US Atlantic Fleet.','世界最大の海軍基地。米大西洋艦隊の母港。','Naval_Station_Norfolk','USN'),
    _dc('d-sandiego','mil','maritime',-117.13,32.68,'Naval Base San Diego','サンディエゴ海軍基地','Principal homeport of the US Pacific surface fleet.','米太平洋水上艦隊の主要母港。','Naval_Base_San_Diego','USN'),
    _dc('d-kitsap','mil','maritime',-122.71,47.72,'Naval Base Kitsap','キトサップ海軍基地','Pacific homeport for US Ohio-class ballistic-missile subs (Bangor).','米オハイオ級SSBNの太平洋拠点（バンゴー）。','Naval_Base_Kitsap','SSBN'),
    _dc('d-kingsbay','mil','maritime',-81.51,30.8,'Kings Bay Sub Base','キングスベイ潜水艦基地','Atlantic homeport for US ballistic-missile submarines.','米SSBNの大西洋拠点。','Naval_Submarine_Base_Kings_Bay','SSBN'),
    _dc('d-liberty','mil','mil',-79.0,35.14,'Fort Liberty (Bragg)','フォート・リバティ','Vast US Army base; home of airborne & special forces.','空挺・特殊部隊を擁する米陸軍大基地。','Fort_Liberty','US Army'),
    _dc('d-pentagon','mil','mil',-77.056,38.871,'The Pentagon','ペンタゴン','Headquarters of the US Department of Defense.','米国防総省の本庁舎。','The_Pentagon','DoD'),
    _dc('d-cheyenne','mil','space',-104.85,38.74,'Cheyenne Mountain','シャイアン・マウンテン','Hardened NORAD command bunker inside a mountain.','山中のNORAD要塞指令所。','Cheyenne_Mountain_Complex','NORAD'),
    _dc('d-whiteman','mil','mil',-93.55,38.73,'Whiteman AFB','ホワイトマン空軍基地','Home of the US B-2 stealth bomber fleet.','米B-2ステルス爆撃機の母基地。','Whiteman_Air_Force_Base','USAF'),
    _dc('d-minot','mil','mil',-101.34,48.42,'Minot AFB','マイノット空軍基地','ICBMs and B-52 bombers — two legs of the US nuclear triad.','ICBMとB-52を擁する核戦力拠点。','Minot_Air_Force_Base','USAF'),
    _dc('d-barksdale','mil','mil',-93.66,32.5,'Barksdale AFB','バークスデール空軍基地','US Air Force Global Strike Command & B-52 base.','米地球規模攻撃軍・B-52の拠点。','Barksdale_Air_Force_Base','USAF'),
    _dc('d-yokosuka','mil','maritime',139.67,35.29,'Yokosuka Naval Base','横須賀海軍基地','Forward base of the US Navy 7th Fleet in Japan.','在日米海軍第7艦隊の前方拠点。','United_States_Fleet_Activities_Yokosuka','USN'),
    _dc('d-kadena','mil','mil',127.77,26.35,'Kadena Air Base','嘉手納基地','Largest US Air Force base in the Pacific (Okinawa).','太平洋最大の米空軍基地（沖縄）。','Kadena_Air_Base','USAF'),
    _dc('d-misawa','mil','mil',141.37,40.7,'Misawa Air Base','三沢基地','Joint US–Japan air & intelligence base in northern Honshu.','本州北部の日米共同基地。','Misawa_Air_Base','USAF/JASDF'),
    _dc('d-osan','mil','mil',127.03,37.09,'Osan Air Base','烏山空軍基地','Frontline US/ROK air base near Seoul.','ソウル近郊の米韓最前線空軍基地。','Osan_Air_Base','USFK'),
    _dc('d-kunsan','mil','mil',126.62,35.9,'Kunsan Air Base','群山空軍基地','US fighter base on Korea’s west coast.','韓国西岸の米戦闘機基地。','Kunsan_Air_Base','USAF'),
    _dc('d-aviano','mil','mil',12.6,46.03,'Aviano Air Base','アヴィアーノ空軍基地','Key US/NATO air base in northern Italy.','北イタリアの米・NATO重要基地。','Aviano_Air_Base','USAF'),
    _dc('d-sigonella','mil','maritime',14.92,37.4,'NAS Sigonella','シゴネラ航空基地','“Hub of the Med” — US naval air station in Sicily.','地中海の要、シチリアの米海軍航空基地。','Naval_Air_Station_Sigonella','USN'),
    _dc('d-rota','mil','maritime',-6.35,36.62,'Naval Station Rota','ロタ海軍基地','US/Spanish base hosting missile-defense destroyers on the Atlantic.','弾道ミサイル防衛艦が展開する米西基地。','Naval_Station_Rota','USN'),
    _dc('d-souda','mil','maritime',24.15,35.53,'Souda Bay','スーダ湾','US/NATO naval base on Crete commanding the eastern Med.','東地中海を扼するクレタ島の米・NATO基地。','Naval_Support_Activity_Souda_Bay','NATO'),
    _dc('d-lakenheath','mil','mil',0.561,52.41,'RAF Lakenheath','レイクンヒース空軍基地','Largest US Air Force base in England (F-35).','英国最大の米空軍基地（F-35）。','RAF_Lakenheath','USAF'),
    _dc('d-menwith','mil','tech',-1.69,54.01,'RAF Menwith Hill','メンウィズヒル基地','Major US/UK signals-intelligence ground station.','米英の主要な信号情報傍受局。','RAF_Menwith_Hill','SIGINT'),
    _dc('d-faslane','mil','maritime',-4.82,56.07,'HMNB Clyde (Faslane)','クライド海軍基地','Home of the UK Trident nuclear-submarine deterrent.','英トライデント核抑止潜水艦の母港。','HMNB_Clyde','RN SSBN'),
    _dc('d-toulon','mil','maritime',5.92,43.1,'Toulon Naval Base','トゥーロン軍港','France’s largest naval base & Mediterranean fleet home.','仏最大の軍港・地中海艦隊の拠点。','Toulon','FR Navy'),
    _dc('d-ilelongue','mil','maritime',-4.49,48.31,'Île Longue','イル・ロング','Base for France’s ballistic-missile submarines.','仏SSBN（戦略原潜）の基地。','Île_Longue','FR SSBN'),
    _dc('d-bahrain','mil','maritime',50.61,26.21,'NSA Bahrain','バーレーン海軍支援施設','Headquarters of the US Navy 5th Fleet in the Gulf.','湾岸の米海軍第5艦隊司令部。','Naval_Support_Activity_Bahrain','USN'),
    _dc('d-psab','mil','mil',47.58,24.06,'Prince Sultan AB','プリンス・スルタン空軍基地','US air hub in Saudi Arabia for Gulf operations.','湾岸作戦の米空軍拠点（サウジ）。','Prince_Sultan_Air_Base','USAF'),
    _dc('d-alisalem','mil','mil',47.52,29.35,'Ali Al Salem AB','アリ・アル・サレム基地','Forward US air base in Kuwait near Iraq.','イラクに近いクウェートの米前線基地。','Ali_Al_Salem_Air_Base','USAF'),
    _dc('d-nevatim','mil','mil',35.01,31.21,'Nevatim Airbase','ネバティム空軍基地','Major Israeli Air Force base (F-35I “Adir”).','イスラエル空軍の主要基地（F-35I）。','Nevatim_Airbase','IAF'),
    _dc('d-hmeimim','mil','mil',35.95,35.41,'Khmeimim Air Base','フメイミム空軍基地','Russia’s main air base in Syria.','シリアにおけるロシアの主要空軍基地。','Khmeimim_Air_Base','RU'),
    _dc('d-engels','mil','mil',46.21,51.48,'Engels-2 Air Base','エンゲルス空軍基地','Home of Russia’s strategic Tu-160/Tu-95 bombers.','ロシア戦略爆撃機の母基地。','Engels-2_(air_base)','RU strat'),
    _dc('d-plesetsk','mil','space',40.68,62.93,'Plesetsk Cosmodrome','プレセツク宇宙基地','Russia’s military spaceport for ICBM & satellite launches.','ロシアの軍事宇宙基地。','Plesetsk_Cosmodrome','RU mil'),
    _dc('d-vladivostok','mil','maritime',131.88,43.11,'Vladivostok','ウラジオストク','Headquarters of Russia’s Pacific Fleet.','ロシア太平洋艦隊の司令部。','Vladivostok','RU Navy'),
    _dc('d-yulin','mil','maritime',109.51,18.23,'Yulin Naval Base','楡林海軍基地','Chinese SSBN base on Hainan with underground submarine pens.','海南島の中国SSBN基地（地下潜水艦壕）。','Yulin_Naval_Base','PLAN'),
    _dc('d-zhanjiang','mil','maritime',110.4,21.2,'Zhanjiang','湛江','Headquarters of China’s South Sea Fleet.','中国南海艦隊の司令部。','South_Sea_Fleet','PLAN'),
    _dc('d-mischief','mil','maritime',115.54,9.9,'Mischief Reef','ミスチーフ礁','Militarised Chinese artificial island in the Spratlys.','南沙の中国人工島・軍事拠点。','Mischief_Reef','PLA'),
    _dc('d-woody','mil','maritime',112.34,16.83,'Woody Island','永興島','China’s military & administrative hub in the Paracels.','西沙諸島における中国の軍事・行政拠点。','Woody_Island','PLA'),
    _dc('d-ream','mil','maritime',103.61,10.52,'Ream Naval Base','リアム海軍基地','Cambodian base expanded with Chinese backing.','中国の支援で拡張されたカンボジアの基地。','Ream_Naval_Base','CN-linked'),
    _dc('d-stirling','mil','maritime',115.68,-32.24,'HMAS Stirling','HMASスターリング','Australia’s west-coast fleet base, central to AUKUS submarines.','AUKUS潜水艦の要となる豪西岸の艦隊基地。','HMAS_Stirling','RAN'),
    _dc('d-darwin','mil','mil',130.95,-12.42,'Darwin (Robertson Bks)','ダーウィン（ロバートソン兵営）','Hosts rotational US Marines in northern Australia.','米海兵隊が輪番展開する豪北部の拠点。','Robertson_Barracks','AU/US'),
    _dc('d-kadamba','mil','maritime',74.13,14.81,'INS Kadamba (Karwar)','INSカダンバ','India’s largest naval base under Project Seabird.','インド最大の海軍基地（シーバード計画）。','INS_Kadamba','IN Navy'),
    _dc('d-vizag','mil','maritime',83.3,17.69,'Visakhapatnam','ヴィシャーカパトナム','Headquarters of India’s Eastern Naval Command & SSBN base.','インド東部海軍司令部・SSBN拠点。','Eastern_Naval_Command','IN Navy'),
    /* ===== +50 strategic-location cards (#R15) — chokepoints, ports, bases, tech & energy ===== */
    _dc('d2-gibraltar','maritime','choke',-5.35,35.97,'Strait of Gibraltar','ジブラルタル海峡','14 km gateway between the Atlantic and the Mediterranean.','大西洋と地中海を結ぶ幅14kmの要衝。','Strait_of_Gibraltar','Chokepoint'),
    _dc('d2-dardanelles','maritime','choke',26.4,40.2,'Dardanelles','ダーダネルス海峡','Turkish strait linking the Aegean to the Sea of Marmara.','エーゲ海とマルマラ海を結ぶトルコの海峡。','Dardanelles','Chokepoint'),
    _dc('d2-kiel','maritime','choke',9.45,54.37,'Kiel Canal','キール運河','World’s busiest artificial waterway, Baltic↔North Sea.','世界一通航量の多い運河（バルト海↔北海）。','Kiel_Canal','Chokepoint'),
    _dc('d2-dover','maritime','choke',1.45,51.0,'Strait of Dover','ドーバー海峡','Busiest shipping lane on Earth between England and France.','英仏間の世界一混雑する航路。','Strait_of_Dover','Chokepoint'),
    _dc('d2-sunda','maritime','choke',105.9,-5.95,'Sunda Strait','スンダ海峡','Indonesian strait between Java and Sumatra.','ジャワ島とスマトラ島の間の海峡。','Sunda_Strait','Chokepoint'),
    _dc('d2-lombok','maritime','choke',115.74,-8.73,'Lombok Strait','ロンボク海峡','Deep alternative passage for large vessels avoiding Malacca.','マラッカを避ける大型船の代替深水航路。','Lombok_Strait','Chokepoint'),
    _dc('d2-korea','maritime','choke',129.5,34.6,'Korea Strait','対馬海峡','Strait between Korea and Japan (Tsushima passage).','韓国と日本の間の海峡（対馬航路）。','Korea_Strait','Chokepoint'),
    _dc('d2-magellan','maritime','choke',-70.4,-53.6,'Strait of Magellan','マゼラン海峡','Historic Atlantic–Pacific passage south of mainland Chile.','チリ南部の大西洋–太平洋歴史的航路。','Strait_of_Magellan','Chokepoint'),
    _dc('d2-goodhope','maritime','choke',18.48,-34.35,'Cape of Good Hope','喜望峰','Southern-Africa cape route used when Suez is closed.','スエズ閉鎖時に使われる南アフリカ航路。','Cape_of_Good_Hope','Route'),
    _dc('d2-ningbo','maritime','maritime',122.07,29.87,'Ningbo-Zhoushan Port','寧波舟山港','World’s busiest port by cargo tonnage.','貨物取扱量で世界最大の港。','Port_of_Ningbo-Zhoushan','Port'),
    _dc('d2-busan','maritime','maritime',129.07,35.08,'Port of Busan','釜山港','South Korea’s largest port and a major transshipment hub.','韓国最大の港・主要中継拠点。','Port_of_Busan','Port'),
    _dc('d2-lalong','maritime','maritime',-118.21,33.74,'LA / Long Beach','ロサンゼルス・ロングビーチ港','Largest container port complex in the Americas.','南北アメリカ最大のコンテナ港群。','Port_of_Los_Angeles','Port'),
    _dc('d2-antwerp','maritime','maritime',4.4,51.27,'Antwerp-Bruges','アントワープ・ブルッヘ港','Europe’s second-largest seaport & top chemical cluster.','欧州第2の港・最大の化学産業集積地。','Port_of_Antwerp-Bruges','Port'),
    _dc('d2-jebelali','maritime','maritime',55.06,25.01,'Jebel Ali Port','ジェベル・アリ港','Largest man-made harbor & Middle East transshipment hub.','世界最大の人工港・中東の中継拠点。','Jebel_Ali_Port','Port'),
    _dc('d2-groton','mil','maritime',-72.09,41.4,'Sub Base New London','ニューロンドン潜水艦基地','Primary US East-coast attack-submarine base (Groton).','米東海岸の主要攻撃型潜水艦基地。','Naval_Submarine_Base_New_London','USN'),
    _dc('d2-mayport','mil','maritime',-81.4,30.39,'Naval Station Mayport','メイポート海軍基地','Atlantic surface-fleet & carrier-capable base in Florida.','大西洋水上艦隊の基地（フロリダ）。','Naval_Station_Mayport','USN'),
    _dc('d2-offutt','mil','mil',-95.91,41.12,'Offutt AFB','オファット空軍基地','Headquarters of US Strategic Command (STRATCOM).','米戦略軍（STRATCOM）の司令部。','Offutt_Air_Force_Base','STRATCOM'),
    _dc('d2-creech','mil','mil',-115.67,36.58,'Creech AFB','クリーチ空軍基地','Hub of US remotely-piloted (drone) operations.','米無人機（ドローン）作戦の中枢。','Creech_Air_Force_Base','USAF'),
    _dc('d2-edwards','mil','space',-117.88,34.9,'Edwards AFB','エドワーズ空軍基地','US flight-test center on a Mojave dry lakebed.','モハーベ砂漠の米飛行試験センター。','Edwards_Air_Force_Base','USAF'),
    _dc('d2-fairford','mil','mil',-1.79,51.68,'RAF Fairford','フェアフォード空軍基地','US strategic-bomber forward base in England.','英国の米戦略爆撃機前方基地。','RAF_Fairford','USAF'),
    _dc('d2-grafenwoehr','mil','mil',11.94,49.7,'Grafenwöhr','グラーフェンヴェーア','Largest US Army training area in Europe.','在欧米陸軍最大の訓練場。','Grafenwöhr_Training_Area','US Army'),
    _dc('d2-mkair','mil','mil',28.49,44.36,'Mihail Kogălniceanu','コガルニチェアヌ基地','Expanding US/NATO air hub on Romania’s Black Sea coast.','黒海沿岸の拡張中の米・NATO空軍拠点。','Mihail_Kogălniceanu_International_Airport','NATO'),
    _dc('d2-tapa','mil','mil',25.96,59.26,'Tapa Army Base','タパ陸軍基地','NATO enhanced-Forward-Presence battlegroup in Estonia.','エストニアのNATO前方展開部隊。','Tapa_Army_Base','NATO eFP'),
    _dc('d2-eielson','mil','mil',-147.1,64.66,'Eielson AFB','アイエルソン空軍基地','Arctic US F-35 base in interior Alaska.','アラスカ内陸の米F-35北極基地。','Eielson_Air_Force_Base','USAF'),
    _dc('d2-keflavik','mil','maritime',-22.6,63.99,'Keflavík','ケプラヴィーク','NATO anti-submarine air station guarding the GIUK gap.','GIUKギャップを守るNATO対潜基地。','Naval_Air_Station_Keflavik','NATO'),
    _dc('d2-futenma','mil','mil',127.76,26.27,'MCAS Futenma','普天間飛行場','US Marine Corps air station in central Okinawa.','沖縄中部の米海兵隊航空基地。','Marine_Corps_Air_Station_Futenma','USMC'),
    _dc('d2-iwakuni','mil','maritime',132.24,34.14,'MCAS Iwakuni','岩国基地','Joint US Marine / Japanese air base on the Inland Sea.','瀬戸内海の日米共同航空基地。','Marine_Corps_Air_Station_Iwakuni','USMC'),
    _dc('d2-changi','mil','maritime',103.99,1.32,'Changi Naval Base','チャンギ海軍基地','Singapore base able to host US aircraft carriers.','米空母も寄港可能なシンガポールの基地。','Changi_Naval_Base','SG/US'),
    _dc('d2-vostochny','tech','space',128.33,51.88,'Vostochny Cosmodrome','ボストチヌイ宇宙基地','Russia’s newest civil spaceport in the Far East.','ロシア極東の最新の民生宇宙基地。','Vostochny_Cosmodrome','Space'),
    _dc('d2-wenchang','tech','space',110.95,19.61,'Wenchang','文昌発射場','China’s coastal heavy-lift launch site (Hainan).','中国沿岸の大型ロケット発射場（海南）。','Wenchang_Space_Launch_Site','Space'),
    _dc('d2-starbase','tech','space',-97.18,25.997,'Starbase','スターベース','SpaceX Starship development & launch site in Texas.','SpaceXのスターシップ開発・発射場。','SpaceX_Starbase','Space'),
    _dc('d2-ksc','tech','space',-80.65,28.57,'Kennedy Space Center','ケネディ宇宙センター','NASA’s primary launch complex in Florida.','NASAの主要打上げ拠点（フロリダ）。','Kennedy_Space_Center','NASA'),
    _dc('d2-iter','tech','tech',5.75,43.7,'ITER','ITER','World’s largest nuclear-fusion experiment (Cadarache).','世界最大の核融合実験炉（カダラッシュ）。','ITER','Fusion'),
    _dc('d2-asml','tech','tech',5.46,51.41,'ASML / Eindhoven','ASML・アイントホーフェン','Sole maker of EUV lithography machines for chips.','EUV露光装置を独占供給する企業の拠点。','ASML_Holding','Semis'),
    _dc('d2-skhynix','tech','tech',127.44,37.27,'SK hynix (Icheon)','SKハイニックス（利川）','Major global memory-chip (DRAM/NAND) fabrication hub.','世界有数のメモリ半導体生産拠点。','SK_Hynix','Semis'),
    _dc('d2-tsukuba','tech','tech',140.1,36.08,'Tsukuba Science City','筑波研究学園都市','Japan’s planned national science & research city.','日本の国立研究学園都市。','Tsukuba_Science_City','Science'),
    _dc('d2-seattle','tech','tech',-122.33,47.6,'Seattle','シアトル','Aerospace (Boeing) & cloud-software (Amazon/MS) hub.','航空宇宙とクラウドソフトの中心地。','Seattle','Tech'),
    _dc('d2-telaviv','tech','tech',34.78,32.08,'Tel Aviv','テルアビブ','“Silicon Wadi” — Israel’s startup & cyber capital.','「シリコンワディ」イスラエルの起業・サイバー中心。','Silicon_Wadi','Tech'),
    _dc('d2-cambridgeuk','tech','tech',0.09,52.21,'Cambridge','ケンブリッジ','“Silicon Fen” research & deep-tech cluster (Arm, AI).','「シリコンフェン」研究・先端技術集積地。','Silicon_Fen','Tech'),
    _dc('d2-permian','geo','energy',-102.5,31.8,'Permian Basin','パーミアン盆地','Most prolific US oil & shale-gas producing region.','米最大の産油・シェールガス地帯。','Permian_Basin','Oil'),
    _dc('d2-prudhoe','geo','energy',-148.3,70.25,'Prudhoe Bay','プルドー湾','Largest US oil field; head of the Trans-Alaska Pipeline.','米最大の油田・アラスカ横断管の起点。','Prudhoe_Bay_Oil_Field','Oil'),
    _dc('d2-jamnagar','geo','energy',69.95,22.35,'Jamnagar Refinery','ジャムナガル製油所','World’s largest oil-refining complex (India).','世界最大の製油所複合体（インド）。','Jamnagar_Refinery','Oil'),
    _dc('d2-itaipu','geo','energy',-54.59,-25.41,'Itaipu Dam','イタイプダム','Binational mega-dam on the Brazil–Paraguay border.','ブラジル・パラグアイ国境の巨大ダム。','Itaipu_Dam','Hydro'),
    _dc('d2-kashagan','geo','energy',51.2,46.8,'Kashagan Field','カシャガン油田','Giant offshore oil field in the northern Caspian Sea.','カスピ海北部の巨大海上油田。','Kashagan_Field','Oil'),
    _dc('d2-atacama','geo','energy',-68.3,-23.5,'Lithium Triangle','リチウムトライアングル','Salar de Atacama — core of global lithium supply.','アタカマ塩湖、世界のリチウム供給の中核。','Salar_de_Atacama','Lithium'),
    _dc('d2-kolwezi','geo','energy',25.47,-10.71,'Kolwezi','コルウェジ','Heart of the DR Congo cobalt & copper belt.','コンゴのコバルト・銅鉱帯の中心。','Kolwezi','Cobalt'),
    _dc('d2-aralsea','geo','geo',59.8,45.0,'Aral Sea','アラル海','Lake that largely dried up — an ecological catastrophe.','大半が干上がった環境破壊の象徴。','Aral_Sea','Climate'),
    _dc('d2-chernobyl','geo','geo',30.1,51.39,'Chernobyl Zone','チェルノブイリ立入禁止区域','Exclusion zone around the 1986 nuclear disaster.','1986年原発事故周辺の立入禁止区域。','Chernobyl_Exclusion_Zone','Nuclear'),
    _dc('d2-kuriles','geo','geo',147.5,44.5,'Kuril Islands','千島列島','Russo-Japanese territorial dispute (Northern Territories).','日露の領土問題（北方領土）。','Kuril_Islands','Disputed'),
    _dc('d2-darien','geo','geo',-77.5,8.4,'Darién Gap','ダリエン地峡','Roadless jungle break in the Pan-American Highway.','パンアメリカン道が途切れる密林地帯。','Darién_Gap','Geo')
  ];
  /* ══ ⚠⚠⚠ (#729) THE TERMS ARE VALUES ON THE ROW. THEY USED TO BE SENTENCES INSIDE THE NAME ═════
     A row is `{n, u}` plus, when its terms are KNOWN, `lic` / `licUrl` / `credit`:
        lic     the licence identifier, spelled as the publisher spells it
        licUrl  where the conditions themselves are published
        credit  TRUE when naming the source is a CONDITION of redistributing it, false when it is
                not. A boolean, because 「表記が必要か」 has a yes and a no and no maybe — the same
                shape scripts/histcities/lang.mjs's LIC() gave it (#R689).
     ⚠ NOTHING IS ADDED THAT THE ROW OR THIS REPOSITORY DID NOT ALREADY STATE. Every value below was
     read either out of this row's own `n` prose («…; ODbL 1.0, build time only») or off a VALUE
     elsewhere in the tree that names the same publisher — scripts/build-country-facts.mjs's
     `licence`, scripts/subcables/sources.mjs, scripts/lib/glottolog.mjs,
     supabase/functions/_shared/radiation-sources.js, docs/AVIATION-DATA-SOURCES.md's table.
     A row whose terms are stated NOWHERE gets no `lic` at all, and that silence is the answer
     ([[intmap-data-must-not-claim-an-author-it-lacks]]): 62 rows could state theirs and 112 could
     not, and inventing 「probably CC BY」 for the rest would be the failure this file was fixing.
     ⚠ THE LICENCE IS NO LONGER REMOVED FROM `n` WHERE IT ALREADY SITS THERE, and must not be: `n`
     is the lookup key of the nine `sourceUse` dictionaries in js/locales/pages.*.js AND the value
     scripts/build-cshapes.mjs and scripts/build-hist-cities.mjs compare against to prove the credit
     they owe is paid. So the prose stays and the value joins it; `useText` below is what keeps the
     reader from being told the same thing twice.
     ⚠ (#729) js/data-governance.js `read()` NOW SEES `lic` / `licUrl` — they were added to its
     SPELLINGS groups in the same round, because a vocabulary that cannot read the one registry a
     reader actually opens is two spellings of one fact. The note below records what the groups held
     before, and why the edit belonged there rather than here: SPELLINGS groups hold
     `licence`/`license` and `licenceUrl`/`licenseUrl`/`licenceHref`/`terms`, and this registry's own
     spelling (#R700's, and the one both readers already call) is `lic`. `credit` it does read: that
     key is in SPELLINGS.attribution, so a boolean here arrives as `creditRequired`. Adding `lic` and
     `licUrl` to those two groups is what makes the other 8 facets of this registry legible to the
     kernel; it is one edit in one place and it is not made here. */
  const DATA_SOURCES=[
    {n:'CARTO basemaps',u:'https://carto.com/attribution/'},
    /* (#R180) the two rendering engines themselves. MapLibre has always been here in spirit; it is
       named explicitly now that it is a CHOICE rather than the only possibility. Both are
       permissively licensed and neither requires an account: the Cesium engine deliberately uses
       no Cesium Ion asset, so it draws the same Esri imagery and the same AWS terrarium elevation
       the MapLibre engine does, and no token is ever set. */
    {n:'MapLibre GL JS',u:'https://maplibre.org/'},
    {n:'CesiumJS',u:'https://cesium.com/platform/cesiumjs/'},
    {n:'Twemoji (Twitter Emoji)',u:'https://github.com/jdecked/twemoji'},
    {n:'Esri World Imagery',u:'https://www.esri.com/'},
    /* (sat-imagery-supply) the regional aerial-photo suppliers of js/imagery-registry.js — each row's terms were read from the supplier's own page on 2026-11-20 */
    {n:'国土地理院（地理院タイル：全国最新写真・空中写真）',u:'https://maps.gsi.go.jp/development/ichiran.html',lic:'国土地理院コンテンツ利用規約',licUrl:'https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html',credit:true},
    {n:'USGS The National Map (Orthoimagery)',u:'https://www.usgs.gov/core-science-systems/national-geospatial-program/national-map',lic:'US Government work (public domain)',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:true},
    {n:'PDOK Luchtfoto (Beeldmateriaal Nederland)',u:'https://www.pdok.nl/introductie/-/article/pdok-luchtfoto-rgb-open-',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'swisstopo SWISSIMAGE',u:'https://www.swisstopo.admin.ch/en/orthoimage-swissimage-10',lic:'swisstopo / BGDI terms of use',licUrl:'https://www.geo.admin.ch/de/allgemeine-nutzungsbedingungen-bgdi',credit:true},
    /* (satellite-change-analysis) what Atlas's geo.imageChange / geo.similar(signal:embedding) read, 2026-11-20 — licence from each publisher's own page or STAC collection */
    {n:'Google AlphaEarth Foundations Satellite Embedding (Google / Google DeepMind, via Source Cooperative)',u:'https://source.coop/tge-labs/aef',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Copernicus Sentinel-2 L2A (ESA; AWS Open Data via Earth Search)',u:'https://registry.opendata.aws/sentinel-2-l2a-cogs/',lic:'Copernicus Sentinel data — free, full and open',credit:true},
    {n:'Copernicus Sentinel-1 RTC (ESA; processed by Catalyst, via Microsoft Planetary Computer)',u:'https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Impact Observatory / Esri 10 m Annual Land Cover (via Microsoft Planetary Computer)',u:'https://planetarycomputer.microsoft.com/dataset/io-lulc-annual-v02',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'OpenStreetMap',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'NASA GIBS / Worldview',u:'https://www.earthdata.nasa.gov/'},
    /* (#R186) the two datasets this round bundles WITH the app rather than fetching at run time —
       both are rebuilt by a script in scripts/, and both are named here because a shipped copy needs
       its attribution as much as a live request does. */
    {n:'NASA Blue Marble (via NASA EOSDIS GIBS)',u:'https://www.earthdata.nasa.gov/'},
    {n:'NOAA sea-surface currents, wind stress and temperature (CoastWatch / PolarWatch ERDDAP)',u:'https://polarwatch.noaa.gov/erddap/griddap/noaacwBLENDEDNRTcurrentsDaily.html'},
    {n:'JPL Solar System Dynamics — planetary satellites',u:'https://ssd.jpl.nasa.gov/sats/elem/'},
    {n:'Hipparcos Catalog (ESA 1997) — CDS I/239',u:'https://www.cosmos.esa.int/web/hipparcos/catalogues'},
    {n:'NASA/JPL Horizons — interplanetary spacecraft trajectories',u:'https://ssd.jpl.nasa.gov/horizons/'},
    {n:'NASA/JPL Small-Body Database (SBDB)',u:'https://ssd.jpl.nasa.gov/tools/sbdb_query.html'},
    {n:'NASA/JPL CNEOS Fireball Data (US Government sensor detections)',u:'https://cneos.jpl.nasa.gov/fireballs/',lic:'Public domain',credit:false},
    {n:'NASA/JPL SBDB Close-Approach Data',u:'https://ssd-api.jpl.nasa.gov/doc/cad.html',lic:'Public domain',credit:false},
    {n:'Launch Library 2 (The Space Devs)',u:'https://thespacedevs.com/llapi',credit:true},
    {n:'IMO Meteor Shower Calendar (International Meteor Organization)',u:'https://www.imo.net/resources/calendar/',credit:true},
    /* ⚠ A CREDIT LINK NAMES THE PUBLISHER'S FRONT, NOT A SERVICE HOST. CDS's service hosts (simbad./
       cdsarc./vizier.cds.unistra.fr) were taken out of DNS in its November 2026 incident, and a credit
       that named one was a dead link for every reader (the production smoke #R533 caught it). The
       publisher's own site cds.unistra.fr stayed up and names the mirrors while a service is down, and
       it is the parent domain of the host scripts/build-deepsky.mjs asks first. The Hipparcos credit
       goes to ESA, who published the catalogue. */
    {n:'SIMBAD — CDS, Strasbourg (deep-sky objects and their published distances)',u:'https://cds.unistra.fr/'},
    /* ⚠ (#R453) REST COUNTRIES IS GONE, AND WITH IT THE ONLY RUN-TIME SOURCE FOR THE COUNTRY CARD'S
       capital / currency / languages / neighbours / timezones / UN-membership rows. Measured on
       production 2026-08-25: every /v3.1 AND /v5 path 301s to a 261-byte deprecation notice, and
       the 301 carries no ACAO, so the browser reported CORS. Those facts are now BUILT IN, by
       scripts/build-country-facts.mjs into data/country-facts.json — so the credit moves to what
       is actually read, and both entries are build time only. mledoze/countries is REST Countries'
       own upstream, which is why the values did not change when the server did; ODbL 1.0 makes
       the first line a licence obligation rather than a courtesy, as it is for OpenStreetMap. */
    {n:"Country facts — mledoze/countries (capital, currency, languages, land borders, UN membership, demonym; ODbL 1.0, build time only)",u:'https://github.com/mledoze/countries',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:"Country facts — IANA Time Zone Database (standard-time offsets, build time only)",u:'https://www.iana.org/time-zones',lic:'Public domain',credit:false},
    {n:'NASA FIRMS',u:'https://firms.modaps.eosdis.nasa.gov/'},
    {n:'RainViewer',u:'https://www.rainviewer.com/'},
    {n:'Open-Meteo',u:'https://open-meteo.com/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Open-Meteo Marine',u:'https://open-meteo.com/en/docs/marine-weather-api',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* (#R577) THE SEA STATE. The wave layer draws two models, and the reader switches between them
       (js/wx-models.js `roles:['wave']`); both arrive through the same Open-Meteo S3 path the other
       forecast layers use, so what is new here is the DATA, not a delivery route. The agency
       spellings are js/wx-models.js's, because that registry is where a model declares who made it.
       ⚠ THE THIRD ROW IS A COLOUR SCALE, NOT A DATA SOURCE, AND IT SAYS SO. The ramp in
       js/waves-palette.js reproduces windy.com's published wave scale byte for byte — twelve stops
       over 0–12 m — because the reader asked for that picture. NOTHING ELSE OF WINDY'S IS USED:
       no tile, no forecast, no request. Their tiles need a 48-hour JWT and their terms do not allow
       third-party use, so the credit is for the twelve numbers and the row is worded so that a
       reader cannot conclude the sea state itself came from there. The legend says the same thing
       in the reader's own language. */
    {n:'ECMWF WAM — ocean wave model (significant wave height, mean direction and period; via Open-Meteo, CC-BY-4.0)',u:'https://www.ecmwf.int/en/research/modelling-and-prediction/marine',lic:'CC-BY-4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'NOAA NCEP GFS Wave — ocean wave model (significant wave height, mean direction and period; via Open-Meteo)',u:'https://polar.ncep.noaa.gov/waves/'},
    {n:'Wave-height colour scale — windy.com (the published twelve-stop scale only; no Windy tiles, forecasts or requests)',u:'https://www.windy.com/'},
    {n:'MET Norway (Locationforecast)',u:'https://api.met.no/'},
    {n:'OSRM (Open Source Routing Machine)',u:'https://project-osrm.org/'},
    {n:'Transitous / MOTIS',u:'https://transitous.org/'},
    {n:'Valhalla (FOSSGIS)',u:'https://valhalla1.openstreetmap.de/'},
    {n:'Google Street View',u:'https://www.google.com/streetview/'},
    {n:'Global Watersheds (mghydro.com)',u:'https://mghydro.com/watersheds/'},
    {n:'GRDC / World Bank — Major River Basins of the World',u:'https://datacatalog.worldbank.org/search/dataset/0041426'},
    {n:'OpenTopoMap',u:'https://opentopomap.org/'},
    {n:'USGS Earthquake Hazards Program',u:'https://earthquake.usgs.gov/',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    /* (live-news-product) «Earthquake record here» (js/quake-history.js) reads the USGS ANSS Comprehensive Earthquake Catalog (ComCat), whose
       entries before the global networks are mostly the ISC-GEM relocations — ComCat serves them with their own network code (iscgem /
       iscgemsup), and ISC-GEM's own terms (CC BY-SA 3.0, isc.ac.uk/iscgem/download.php) ask for the credit; the card's footer and the map
       source's attribution name it. Read live by the reader's browser; IntMap ships no copy. */
    {n:'ISC-GEM Global Instrumental Earthquake Catalogue (International Seismological Centre / GEM Foundation) — through USGS ComCat',u:'https://www.isc.ac.uk/iscgem/',lic:'CC BY-SA 3.0',licUrl:'https://creativecommons.org/licenses/by-sa/3.0/',credit:true,
     cite:'Storchak, D.A. et al. ISC-GEM Global Instrumental Earthquake Catalogue (1904–), International Seismological Centre / GEM Foundation, doi:10.31905/D808B825'},
    /* (wave4-science) «Aftershock forecast» (js/aftershock.js): the prior of every forecast is USGS's own — the generic Reasenberg–Jones
       parameters per tectonic regime (Page et al. 2016), the catalogue-completeness rules and the García et al. (2012) regime table, shipped
       unchanged from the OpenSHA OAF repository (CC0) in data/aftershock-regimes.json.gz (scripts/build-aftershock-regimes.mjs). CC0 asks
       for no credit; the card, Atlas and the method page name it all the same. */
    {n:'USGS Operational Aftershock Forecasting — generic parameters and tectonic regimes (OpenSHA OAF)',u:'https://github.com/opensha/opensha-oaf',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false,
     cite:'Page, M.T. et al. (2016) Three ingredients for improved global aftershock forecasts. BSSA 106(5):2290–2301, doi:10.1785/0120160073; García, D. et al. (2012) BSSA 102(1):185–203'},
    /* (weekly-earth) «This week on Earth» (weekly/ and Atlas time.weeklyEarth): the natural events NASA's EONET tracks, read at
       BUILD time by scripts/build-weekly-earth.mjs into data/weekly-earth.json — the reader's browser never asks EONET anything.
       A U.S. Government work; NASA asks to be acknowledged, and every page and answer built from it names EONET and the
       originating source of each event. The name below is the `paidBy` of that builder's GOVERNANCE (check:datagov). */
    {n:'NASA EONET — Earth Observatory Natural Event Tracker',u:'https://eonet.gsfc.nasa.gov/',lic:'U.S. Government work — not subject to copyright',licUrl:'https://www.nasa.gov/nasa-brand-center/images-and-media/',credit:true},
    {n:'OpenStreetMap Overpass API',u:'https://wiki.openstreetmap.org/wiki/Overpass_API',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Wikidata Query Service',u:'https://query.wikidata.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:'GeoNames',u:'https://www.geonames.org/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* (#R284) also the warning layer's last shape rung — the ADM1/ADM2 outline of a warning area
       that is in no NUTS, in no national file and in nothing the WMO register happens to hold today. */
    {n:'geoBoundaries',u:'https://www.geoboundaries.org/'},
    {n:'GDELT Project',u:'https://www.gdeltproject.org/'},
    /* ⚠ THE LINK IS THE HOST THAT ACTUALLY ANSWERS. It used to point at fxratesapi.com, which on a
       plain load refuses with 429 (`x-ratelimit-remaining: 0`) because the keyless allowance is 61
       calls a day; open.er-api.com — ExchangeRate-API's keyless endpoint — is the first choice for
       both the FX widget and the bottom ticker, and fxratesapi is the fallback an API key restores. */
    {n:'Market data (ER-API / fxratesapi · gold-api · CoinGecko · alternative.me)',u:'https://www.exchangerate-api.com/'},
    /* (#R533) ⚠ THE HOST IS UNCHANGED AND THE PATH IN FRONT OF IT IS NOT. The Companies tab asks
       IntMap's own Supabase Edge Function `quotes-relay` first and drops to the shared public CORS
       relay ladder only when that cannot be reached; the bottom ticker keeps the ladder it always
       had. Upstream is still Yahoo's keyless v8/finance/spark & v8/finance/chart, and a ticker
       symbol is still the whole of the request — which is why the NAME of the source did not change
       here: what changed is who carries the bytes, and the description (sourceUse) is where a
       reader is told so. */
    {n:'Yahoo Finance',u:'https://finance.yahoo.com/'},
    /* (#R354) the company atlas — docs/COMPANIES.md §10. All four are read at BUILD time and
       shipped as data/companies/; the browser calls none of them. OSM's ODbL makes the second
       line a licence obligation rather than a courtesy. */
    {n:"Company atlas — Wikidata (identity, headquarters, officers, subsidiaries, facilities)",u:'https://www.wikidata.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:"Company atlas — OpenStreetMap (operator / owner / brand :wikidata, Overpass API)",u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:"SEC EDGAR — XBRL company facts",u:'https://www.sec.gov/edgar/sec-api-documentation'},
    {n:"GLEIF — Global LEI Index",u:'https://www.gleif.org/en/lei-data/gleif-golden-copy'},
    {n:"Natural Earth (admin-0 boundaries, build time only)",u:'https://www.naturalearthdata.com/',lic:'Public domain',credit:false},
    /* (#R533) ⚠ THE NAME THAT STOOD HERE WAS A HOST THAT NO LONGER EXISTS. Clearbit's Logo API was
       deprecated 2025-03-18 and shut down 2025-12-08 after the HubSpot acquisition; logo.clearbit.com
       resolves on NO public resolver today (8.8.8.8 / 1.1.1.1 / 9.9.9.9 each answer with the
       authoritative SOA and no A or CNAME), and one opening of the Companies tab in production
       produced 189 net::ERR_NAME_NOT_RESOLVED. WHICH image is a company's logo is now Wikidata's
       answer (property P154), resolved at BUILD time into data/companies/ — 435 of 533 companies
       have one — and the bytes are SERVED by Wikimedia Commons. Google's favicon service is the
       fallback for the rest, a monogram is the floor, and the browser asks Wikidata nothing. */
    {n:"Company logos — Wikidata (P154) via Wikimedia Commons, Google favicons as fallback",u:'https://commons.wikimedia.org/'},
    {n:'Wikipedia (Wikimedia REST API)',u:'https://www.wikipedia.org/'},
    /* (news-event-history · backfill) the dated record the news archive is extended back with. Read by IntMap's own server, never by the browser. */
    {n:'Past news events — Wikipedia «Portal:Current events» (daily pages; sentences and the publishers they cite)',u:'https://en.wikipedia.org/wiki/Portal:Current_events',lic:'CC BY-SA 4.0',licUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:true},
    {n:'Live cameras — OpenStreetMap (Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:contact:webcam',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (#R388) the railway atlas. ⚠ THIS REPLACED A NATURAL EARTH LAYER, SO THE TERMS CHANGED WITH IT:
       Natural Earth is public domain and required no attribution; OpenStreetMap is ODbL 1.0 and does.
       The credit is on the map whenever the layer is on (the source declares it) and here. */
    {n:'World railways — OpenStreetMap (railway=rail/narrow_gauge/light_rail/subway/tram/construction, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:railway',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Port hinterlands — rail reachability from OpenStreetMap rail, ports (Wikidata CC0, Eurostat mar_go_aa CC BY 4.0, UN/LOCODE), cities (GeoNames CC BY 4.0) and company-atlas factory sites',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Power plants — Global Power Plant Database 1.3.0 (WRI, Global Energy Observatory, Google, KTH, Enipedia; CC BY 4.0)',u:'https://datasets.wri.org/datasets/global-power-plant-database',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* (#R254) the data-center layer: OSM's own surveyed buildings (ODbL) plus the operators' published region lists */
    {n:'Data centers — OpenStreetMap (telecom/man_made/building = data_center, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:telecom%3Ddata_center',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (#R255) the four surveyed-facility layers — js/osm-facilities.js. Same live Overpass path,
       same ODbL terms; each card prints the object’s own tags and links to the object itself. */
    {n:'Diplomatic missions — OpenStreetMap (amenity=embassy / office=diplomatic, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dembassy',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Military sites — OpenStreetMap (military=*, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:military',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Health facilities — OpenStreetMap (amenity=hospital/clinic/doctors/pharmacy, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:healthcare',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Telecom & internet infrastructure — OpenStreetMap (telecom=*, communications towers, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:telecom',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (#R258/#R261) the eight further surveyed-facility layers — same engine, same live Overpass
       path, same ODbL terms. ⚠ #R258 shipped `osmpower`/`osmextract` WITHOUT registering them
       here, so two layers were drawing OSM data with no entry on the sources page; both are
       added with the six this round adds. */
    {n:'Power plants & grid — OpenStreetMap (power=plant/substation/generator, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:power',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Mines, quarries & wells — OpenStreetMap (landuse=quarry, man_made=mineshaft/petroleum_well, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:landuse%3Dquarry',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Airports & air infrastructure — OpenStreetMap (aeroway=aerodrome/terminal/heliport, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:aeroway',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Ports, harbours & terminals — OpenStreetMap (harbour, landuse=port, ferry terminals, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Key:harbour',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Water & wastewater plant — OpenStreetMap (man_made=water_works/wastewater_plant/pumping_station, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:man_made%3Dwater_works',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Universities & research institutes — OpenStreetMap (amenity=university/college/research_institute, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:amenity%3Duniversity',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Emergency services — OpenStreetMap (fire_station / police / ambulance_station, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dfire_station',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Spaceports & satellite ground stations — OpenStreetMap (aeroway=spaceport, man_made=launch_pad/satellite_dish, Overpass API)',u:'https://wiki.openstreetmap.org/wiki/Tag:man_made%3Dsatellite_dish',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (#R266) the round's new datasets */
    {n:'Annual precipitation, 1981–2010 normal — CHELSA V2.1 bio12 (30 arc-seconds, ~1 km)',u:'https://chelsa-climate.org/'},
    {n:'Annual precipitation by year, 1981–2020 — GPCC Full Data Monthly V2022, Deutscher Wetterdienst (0.5°, gauge analysis over land)',u:'https://opendata.dwd.de/climate_environment/GPCC/full_data_monthly_v2022/05/'},
    {n:'Religion and language composition by country — CIA World Factbook (US Government work, public domain)',u:'https://www.cia.gov/the-world-factbook/',lic:'Public domain',credit:false},
    {n:'Language identity, genealogical classification and endangerment status — Glottolog (CC BY 4.0)',u:'https://glottolog.org/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Weather warnings, Canada — Environment and Climate Change Canada (OGC API — Features)',u:'https://api.weather.gc.ca/collections/weather-alerts'},
    {n:'Weather warnings, Europe — MeteoAlarm (EUMETNET), 35 national services',u:'https://feeds.meteoalarm.org/'},
    {n:'Weather warnings, China — China Meteorological Administration public warning list',u:'https://www.nmc.cn/'},
    /* ══ (#R273) THE WARNING LAYER'S SOURCES, ONE PER COUNTRY — GDACS was removed this round ══════ */
    {n:'気象警報・注意報 — 気象庁 (Japan Meteorological Agency, bulletin list r8, by municipality)',u:'https://www.jma.go.jp/bosai/warning/'},
    {n:'気象庁の警報階級と配色 (JMA warning levels 20/30/40/50 and their published colours)',u:'https://www.jma.go.jp/bosai/warning/'},
    {n:'行政区域データ（市区町村界）— 国土交通省 国土数値情報 N03 (via smartnews-smri/japan-topography)',u:'https://nlftp.mlit.go.jp/ksj/'},
    {n:'Weather warnings, United States — NOAA National Weather Service (api.weather.gov, CAP)',u:'https://api.weather.gov/alerts/active'},
    /* (#R383) the SHAPES for the zone codes those alerts are filed against — NOAA's own published
       reference layers, read as an index. What is in force still comes from api.weather.gov. */
    {n:'US public forecast, fire weather, marine and county zone boundaries — NOAA nws_reference_map',u:'https://mapservices.weather.noaa.gov/static/rest/services/nws_reference_maps/nws_reference_map/MapServer'},
    {n:'Warnungen — Deutscher Wetterdienst GeoServer (Warnungen_Landkreise, WFS)',u:'https://maps.dwd.de/geoserver/dwd/ows'},
    {n:'Farevarsler — MET Norway MetAlerts 2.0',u:'https://api.met.no/weatherapi/metalerts/2.0/'},
    {n:'Avisos meteorológicos — INMET (Instituto Nacional de Meteorologia, Brazil)',u:'https://apiprevmet3.inmet.gov.br/avisos/ativos'},
    {n:'Weather warnings, Australia — Bureau of Meteorology',u:'https://api.weather.bom.gov.au/v1/warnings'},
    {n:'Weather warnings, Hong Kong — Hong Kong Observatory Open Data (warnsum)',u:'https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum'},
    {n:'Weather advisories, the Philippines — PAGASA-DOST public alert feed (CAP)',u:'https://publicalert.pagasa.dost.gov.ph/feeds/'},
    {n:'災害告警 — 中央氣象署 CWA (Taiwan), via the NCDR CAP aggregator',u:'https://alerts.ncdr.nat.gov.tw/'},
    {n:'Weather warnings, New Zealand — MetService public CAP alerts',u:'https://alerts.metservice.com/cap/rss'},
    /* (#R275) every other country: its OWN national service, republished by the WMO's register */
    {n:'Weather warnings worldwide — national meteorological services via the WMO Severe Weather Information Centre (CAP)',u:'https://severeweather.wmo.int/'},
    {n:'WMO Members and their CAP implementation status (which national service files CAP, and which does not)',u:'https://severeweather.wmo.int/'},
    {n:'AWS Global Infrastructure — regions',u:'https://aws.amazon.com/about-aws/global-infrastructure/regions_az/'},
    {n:'Microsoft Azure — datacenter locations',u:'https://datacenters.microsoft.com/globe/explore/'},
    {n:'Google Cloud — locations',u:'https://cloud.google.com/about/locations'},
    {n:'Oracle Cloud — public cloud regions',u:'https://www.oracle.com/cloud/public-cloud-regions/'},
    {n:'Meta — data centers',u:'https://datacenters.atmeta.com/'},
    {n:'TOP500 — supercomputer sites',u:'https://top500.org/lists/top500/'},
    {n:'Transport for London — JamCams',u:'https://api.tfl.gov.uk/'},
    {n:'Caltrans — California DOT CCTV',u:'https://cwwp2.dot.ca.gov/'},
    {n:'Fintraffic / Digitraffic — Finland road-weather cameras',u:'https://www.digitraffic.fi/en/'},
    {n:'OpenTrafficCamMap — US state DOT cameras',u:'https://github.com/AidanWelch/OpenTrafficCamMap'},
    {n:'US / Canada DOT “511” traffic cameras',u:'https://511ny.org/'},
    {n:'Mapzen / AWS Terrain Tiles — elevation model (DEM)',u:'https://registry.opendata.aws/terrain-tiles/'},
    /* (#R176) the published models the seismic and sunlight engines COMPUTE from — the coefficients are
       the data, the numbers on screen are derived from them (standing instruction 4). */
    {n:'IASP91 reference Earth model — Kennett & Engdahl (1991)',u:'https://doi.org/10.1111/j.1365-246X.1991.tb06724.x'},
    {n:'Brune (1970) source model · Hanks & Kanamori (1979) · Boore stochastic method',u:'https://doi.org/10.1029/JB075i026p04997'},
    {n:'Wald, Quitoriano, Heaton & Kanamori (1999) — PGV → Modified Mercalli intensity',u:'https://doi.org/10.1193/1.1586058'},
    /* (#R189) the two models the terrain-aware intensity field and the JMA display compute from */
    {n:'Wald & Allen (2007) — topographic slope → Vs30 site proxy',u:'https://doi.org/10.1785/0120060267'},
    {n:'気象庁「計測震度の算出方法」 (JMA instrumental seismic intensity)',u:'https://www.data.jma.go.jp/eqev/data/kyoshin/kaisetsu/calc_sindo.html'},
    {n:'Okada (1985) · Wells & Coppersmith (1994) · Atkinson & Silva (2000)',u:'https://doi.org/10.1785/BSSA0750041135'},
    {n:'Kotani et al. (1998) — Manning roughness for tsunami run-up computation',u:'https://doi.org/10.2208/prohe.42.559'},
    {n:'Kasten & Young (1989) air mass · Meinel & Meinel clear-sky beam',u:'https://doi.org/10.1364/AO.28.004735'},
    {n:'GEBCO 2020',u:'https://www.gebco.net/'},
    {n:'AWS Terrain Tiles',u:'https://registry.opendata.aws/terrain-tiles/'},
    {n:'Beck et al. Köppen-Geiger (2018)',u:'https://www.nature.com/articles/sdata2018214'},
    {n:'MarineRegions',u:'https://www.marineregions.org/'},
    /* ══ (#R347) THE SUBMARINE-CABLE LAYER IS NOW SIX SOURCES, NOT ONE ═══════════════════════════
       Up to this round the layer drew TeleGeography's schematic geometry directly. It still supplies
       the inventory — which cables exist, their names, owners, landing points and the connection
       structure — but the ROUTES are rebuilt offline by scripts/build-subcables.mjs: surveyed
       positions from the government datasets below wherever a cable can be identified in one by name
       AND place, and a least-cost path over the sea floor everywhere else. Every one of these is
       named here because the map now carries their data. */
    /* ⚠ THE NAME IS THE KEY. `js/locales/pages.<code>.js` describes every row by its `n`, and
       tests/hazard-other-i18n-registry-checks.test.mjs #R218 ⑤ requires all nine — so renaming a row is renaming it in nine files. */
    {n:'TeleGeography Submarine Cable Map',u:'https://www.submarinecablemap.com/',lic:'CC BY-SA 4.0',credit:true},
    /* ══ (#R565) THE INTERNET ITSELF, AS A THING THAT CAN BE MEASURED ═══════════════════════════
       The cables above are the plant; these three are the observation of whether traffic is moving
       over it. All three are read DIRECTLY BY THE READER'S BROWSER and nothing is mirrored here —
       which is not only a performance choice: RIPE's own terms forbid re-distributing their data,
       and reading live is what satisfies that. IODA's payload states its own copyright, so it is
       reproduced verbatim rather than paraphrased. docs/INTERNET-HEALTH.md holds the terms of each
       and the measured reason Cloudflare Radar and OONI are not in this list. */
    {n:'IODA — Internet Outage Detection and Analysis (Georgia Tech)',u:'https://ioda.inetintel.cc.gatech.edu/'},
    {n:'RIPE Atlas',u:'https://atlas.ripe.net/'},
    {n:'RIPEstat (RIPE NCC)',u:'https://stat.ripe.net/'},
    {n:'NOAA Office for Coastal Management — Marine Cadastre',u:'https://marinecadastre.gov/',lic:'US Government work — not subject to copyright (17 U.S.C. §105)',credit:false},
    {n:'EMODnet Human Activities — submarine cables',u:'https://emodnet.ec.europa.eu/en/human-activities',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'ACMA / Geoscience Australia — Australian submarine cable locations',u:'https://www.arcgis.com/home/item.html?id=bc1e7fb37fca40faa5dafbc8a5a4dc3c',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Natural Earth 1:10m physical — lakes',u:'https://www.naturalearthdata.com/',lic:'Public domain',credit:false},
    /* (#R495) …and the same publisher's 1:10m physical COASTLINE, simplified to a 2 km tolerance at
       build time (scripts/build-coastline.mjs) into data/coastline.json.gz. It is what makes
       「海から200km以上の都市」 a measurement instead of a research question: js/coastline.js reads it
       and js/atlas-query.js turns it into the `coastKm` / `seaKm` columns. Public domain. */
    {n:'Natural Earth 1:10m physical — coastline',u:'https://www.naturalearthdata.com/',lic:'Public domain',credit:false},
    {n:'NASA SEDAC GPW v4',u:'https://sedac.ciesin.columbia.edu/'},
    {n:'UNDP / EIU / SIPRI / World Bank',u:'https://hdr.undp.org/'},
    {n:'AISstream.io',u:'https://aisstream.io/'},
    {n:'Digitraffic / Fintraffic (marine AIS)',u:'https://www.digitraffic.fi/en/marine-traffic/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'adsb.lol',u:'https://www.adsb.lol/',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'airplanes.live',u:'https://airplanes.live/'},
    /* (#R666) ⚠ THE RUNWAY UPSTREAM HAD NEVER BEEN CREDITED HERE. js/map-extras.js has read
       OurAirports at run time since #R8c (and the flight sim's real thresholds since #R119); this
       round added a SECOND, build-time use — data/airports.json, scheduled-airline infrastructure
       per country, which weights the pandemic simulator's international spread. Public domain, so
       the line is a statement of provenance rather than a licence obligation; it is here because a
       reader must be able to see that the connectivity figure is INFRASTRUCTURE, not traffic. */
    {n:'OurAirports — airport size class & scheduled service (runway geometry at run time; per-country air connectivity at build time; public domain)',u:'https://ourairports.com/data/',lic:'Public domain',credit:false},
    /* (#R678) ⚠ THE ROUTE NETWORK IS A LICENCE OBLIGATION, NOT ONLY A COURTESY. OpenFlights is
       ODbL 1.0 — share-alike — so a derived database that is published has to name it and carry the
       same terms. data/mobility.json is that derived database (per-country-pair route counts), and
       it weights which country the pandemic simulator's outbreak reaches next.
       ⚠ AND THE ROW SAYS THE DATE, because the reader needs it: the upstream stopped being updated
       in June 2014 and says so itself. A credit that hid that would be the wrong credit. */
    {n:'OpenFlights — airline route database (country-pair route counts for the pandemic simulator; snapshot of June 2014, no longer updated; ODbL 1.0)',u:'https://openflights.org/data.php',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (wave4-mobility) World flows (js/world-flows.js) — the record scripts/build-world-flows.mjs reads into data/world-flows.json.
       CC BY 3.0 IGO allows commercial reuse with credit: the IMS 2024 workbook states it on every sheet (read 2026-10-13). The name
       below is the `paidBy` of that builder's GOVERNANCE. */
    {n:'UN DESA Population Division — International Migrant Stock 2024 (CC BY 3.0 IGO)',u:'https://www.un.org/development/desa/pd/content/international-migrant-stock',lic:'CC BY 3.0 IGO',licUrl:'https://creativecommons.org/licenses/by/3.0/igo/',credit:true,
     cite:'United Nations Department of Economic and Social Affairs, Population Division (2024). International Migrant Stock 2024.'},
    /* (#R678) WHO Global Health Observatory — the UHC service coverage index (SDG 3.8.1) and IHR
       SPAR capacity 7, which give the pandemic simulator each country's medical capacity and
       emergency-response capability instead of the GDP proxy all four capacities used to share.
       CC BY-NC-SA 3.0 IGO, so the attribution is required rather than optional. The immunisation
       coverage that feeds vaccine delivery and the measles starting immunity is the same WHO/UNICEF
       WUENIC series, reached through the World Bank row below. */
    {n:'WHO Global Health Observatory — UHC service coverage index & IHR SPAR (CC BY-NC-SA 3.0 IGO)',u:'https://www.who.int/data/gho',lic:'CC BY-NC-SA 3.0 IGO',credit:true},
    {n:'CelesTrak',u:'https://celestrak.org/'},
    {n:'satellite.js',u:'https://github.com/shashwatak/satellite-js'},
    {n:'Planespotters.net',u:'https://www.planespotters.net/photo/api'},
    {n:'NOAA SWPC',u:'https://www.swpc.noaa.gov/'},
    /* (#R290) …and the warning layer's world administrative index — `data/admin1-world.json.gz`,
       4,515 first-level units across 247 countries, simplified from Natural Earth 10 m at build
       time by scripts/build-admin1.mjs. It is what lets 「発令なし」 be drawn at the UNIT for every
       country rather than for the fifty this map held a closer index for. Public domain.
       The same row covers data/ne-countries/ — the admin-0 countries at 110 m / 50 m / 10 m, served
       from this site at one pinned commit by scripts/build-ne-countries.mjs. */
    {n:'Natural Earth',u:'https://www.naturalearthdata.com/',lic:'Public domain',credit:false},
    /* (#R197) the three sources the global tsunami model and the space explorer added */
    {n:'AWS Terrain Tiles — the bundled global sea floor',u:'https://registry.opendata.aws/terrain-tiles/'},
    {n:'Solar System Scope — planetary surface textures',u:'https://www.solarsystemscope.com/textures/'},
    {n:'USGS Gazetteer of Planetary Nomenclature',u:'https://planetarynames.wr.usgs.gov/',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    /* (#R263) the shipped earth model the earthquake simulator's regional constants come from,
       and the recordings its validation harness is scored against */
    {n:'CRUST1.0 — global crustal model',u:'https://igppweb.ucsd.edu/~gabi/crust1.html'},
    {n:'USGS Slab2 — subduction zone geometry',u:'https://www.sciencebase.gov/catalog/item/5aa1b00ee4b0b1c392e86467',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    {n:'Bird (2003) PB2002 plate boundaries',u:'https://github.com/fraxen/tectonicplates'},
    {n:'USGS ShakeMap station lists',u:'https://earthquake.usgs.gov/data/shakemap/',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    {n:'OpenRailwayMap / OpenSeaMap',u:'https://www.openrailwaymap.org/'},
    {n:'Wikipedia / Wikimedia',u:'https://www.wikipedia.org/'},
    /* (own-fetch-relay) kept as a row so the page can say they are NO LONGER used, and what replaced them — the link is now the
       list our own fetch-relay forwards, not the public relay's homepage */
    {n:'Public CORS relays (allorigins.win, corsproxy.io, corsfix.com, codetabs.com)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/supabase/functions/_shared/fetch-relay-policy.js'},
    {n:'Google News',u:'https://news.google.com/'},
    {n:'OpenFreeMap / OpenMapTiles',u:'https://openfreemap.org/'},
    {n:'PLATEAU 3D city models (MLIT Japan)',u:'https://www.mlit.go.jp/plateau/',lic:'PLATEAU site policy (compatible with CC BY 4.0)',licUrl:'https://www.mlit.go.jp/plateau/site-policy/',credit:true},
    /* industrial siting (data/siting-jp.json, scripts/build-siting-jp.mjs): each value keeps its own source and terms */
    {n:'JEPX spot market area prices (Japan Electric Power Exchange)',u:'https://www.jepx.jp/electricpower/market-data/spot/',lic:'JEPX terms of use (source credit)',licUrl:'https://www.jepx.jp/',credit:true},
    {n:'National Land Numerical Information — Land Price Public Announcement (MLIT Japan)',u:'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L01-2026.html',lic:'PDL 1.0 (compatible with CC BY 4.0)',licUrl:'https://nlftp.mlit.go.jp/ksj/other/agreement.html',credit:true},
    {n:'Regional minimum wages (Ministry of Health, Labour and Welfare, Japan)',u:'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/minimumichiran/',lic:'Government Standard Terms of Use (compatible with CC BY 4.0)',licUrl:'https://www.mhlw.go.jp/chosakuken/index.html',credit:true},
    {n:'SSDSE-B Standardized Statistical Data Set (Statistics Bureau of Japan / NSTAC)',u:'https://www.nstac.go.jp/use/literacy/ssdse/',lic:'Government Standard Terms of Use (compatible with CC BY 4.0)',licUrl:'https://www.nstac.go.jp/use/literacy/ssdse/',credit:true},
    {n:'e-Gov Laws API — Factory Location Act (Digital Agency, Japan)',u:'https://laws.e-gov.go.jp/',lic:'Government Standard Terms of Use (statute text)',licUrl:'https://laws.e-gov.go.jp/terms/',credit:true},
    {n:'3D BAG (Netherlands 3D buildings)',u:'https://3dbag.nl/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Re:Earth Buildings (worldwide 3D buildings)',u:'https://buildings.reearth.land/',lic:'ODbL 1.0 (OpenStreetMap contributors, Overture Maps Foundation)',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Google Fonts (Noto Sans JP / SC / TC)',u:'https://fonts.google.com/noto'},
    {n:'Inter / Pretendard (bundled, SIL OFL 1.1)',u:'https://rsms.me/inter/',lic:'SIL OFL 1.1',credit:true},
    {n:'ESA WorldCover',u:'https://esa-worldcover.org/'},
    {n:'RESOLVE / WWF Ecoregions 2017',u:'https://ecoregions.appspot.com/'},
    {n:'UNESCO World Heritage Centre',u:'https://whc.unesco.org/en/list/'},
    /* (#R567) the List itself is UNESCO's; whether a property is on the List in Danger TODAY is
       not — the Centre's own XML has not maintained that column since 2014 (scripts/build-whs.mjs
       names the four measured cases), so the layer asks Wikidata for it and credits both. */
    {n:'Smithsonian GVP',u:'https://volcano.si.edu/'},
    /* (#R353) Volcano Intelligence — the five live sources beside the bundled GVP catalog. Four of
       them the browser reads directly; the two without CORS go through supabase/functions/volcano-feed. */
    {n:'Smithsonian / USGS Weekly Volcanic Activity Report',u:'https://volcano.si.edu/reports_weekly.cfm'},
    {n:'USGS Volcano Hazards Program — HANS (alert levels, aviation colour codes, VONA)',u:'https://volcanoes.usgs.gov/vhp/updates.html',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    {n:'USGS Volcano Hazards Program — published volcano hazard zones',u:'https://www.usgs.gov/programs/VHP',lic:'Public domain',licUrl:'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits',credit:false},
    {n:'噴火警報・予報 — 気象庁 (JMA volcano warnings and eruption warning levels)',u:'https://www.jma.go.jp/bosai/map.html#contents=volcano'},
    {n:'International SIGMET (volcanic ash) — NOAA Aviation Weather Center',u:'https://aviationweather.gov/'},
    {n:'NASA GIBS — OMPS SO₂, upper troposphere & stratosphere',u:'https://www.earthdata.nasa.gov/'},
    /* (#R585) MEASURED RADIATION — the national gamma dose-rate networks. Attribution is a LICENCE
       CONDITION for most of these, not a courtesy, so the layer legend also names whichever of them
       actually answered. The roster and the licence text are canonical in docs/RADIATION.md; the
       machine-readable roster is supabase/functions/_shared/radiation-sources.js.
       ⚠ EURDEP IS DELIBERATELY ABSENT. Its data stays under each national provider's copyright and
       may not be reused without their prior written agreement — and BfS's own site policy says the
       same thing about the third-party data it mirrors, which is why its `eurdep_latestValue` layer
       is not carried either even though it fetches. */
    {n:'Bundesamt für Strahlenschutz (BfS) — ODL-Messnetz (Datenlizenz Deutschland – Namensnennung – Version 2.0)',u:'https://odlinfo.bfs.de/',lic:'Datenlizenz Deutschland – Namensnennung – Version 2.0',licUrl:'https://www.govdata.de/dl-de/by-2-0',credit:true},
    {n:'原子力規制委員会 — 放射線モニタリング情報 (Nuclear Regulation Authority, Japan; 政府標準利用規約 2.0)',u:'https://www.ramis.nra.go.jp/',lic:'政府標準利用規約 2.0',credit:true},
    {n:'Säteilyturvakeskus (STUK) via Ilmatieteen laitos open data (CC BY 4.0)',u:'https://en.ilmatieteenlaitos.fi/open-data',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'US EPA RadNet',u:'https://www.epa.gov/radnet',lic:'Public domain (work of the U.S. federal government)',credit:false},
    {n:'RIVM — Nationaal Meetnet Radioactiviteit (CC0 1.0)',u:'https://www.rivm.nl/nationaal-meetnet-radioactiviteit',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:'Hong Kong Observatory — ambient gamma radiation (data.gov.hk)',u:'https://data.weather.gov.hk/',lic:'data.gov.hk Terms of Use (redistribution permitted with attribution)',licUrl:'https://data.gov.hk/en/terms-and-conditions',credit:true},
    {n:'SaveEcoBot / data.gov.ua — radiation monitoring (CC BY)',u:'https://data.gov.ua/',lic:'CC BY',credit:true},
    /* (radiation-hindcast) the 2011 answer-check: data/radiation-hindcast.json, built by scripts/build-radiation-hindcast.mjs.
       The row's name is the bundle's `paidBy`, because the attribution is a condition and the gate reads it as a value. */
    {n:'Fukushima Cs-137 deposition survey (MEXT/NRA via IRSN, CC BY 4.0)',u:'https://doi.org/10.5281/zenodo.7016491',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* (science-next) the release the accident had, hour by hour — data/fukushima-release.json, built by scripts/build-fukushima-release.mjs.
       The name is the bundle's paidBy (the CC BY credit is a condition). */
    {n:'Fukushima Daiichi release time series (JAEA, Katata et al. 2015, CC BY 3.0)',u:'https://doi.org/10.5194/acp-15-1029-2015',lic:'CC BY 3.0',licUrl:'https://creativecommons.org/licenses/by/3.0/',credit:true},
    /* (#R650) WHO Disease Outbreak News — the layer's own archive (data/who-don.json.gz, built by
       scripts/build-who-don.mjs) AND the live tail the page reads straight from WHO. ONE ROW: it is
       one publication from one organisation, whichever of the two paths a given item arrived by. */
    {n:'WHO Disease Outbreak News',u:'https://www.who.int/emergencies/disease-outbreak-news'},
    {n:'DeepStateMap',u:'https://deepstatemap.live/'},
    /* ⚠ (#R679) THE LICENCE IS PART OF THE CITATION NOW, BECAUSE IntMap REDISTRIBUTES THIS.
       Until this round these snapshots were only FETCHED at runtime from the upstream repository;
       data/hist-eras.js ships them, which is a different act. Read from the repository itself,
       2026-09-10: LICENSE is the full text of the GNU GPL v3, GitHub's own licence detection says
       `gpl-3.0`, and README.md names no licence at all — there is no CC declaration anywhere in
       it, contrary to what several downstream copies assume. What is stated is what was read. */
    {n:'historical-basemaps (aourednik) — GPL-3.0',u:'https://github.com/aourednik/historical-basemaps',lic:'GPL-3.0',credit:true},
    /* (hist-coverage-expansion) Cliopatria — Seshat Global History Databank's world-wide polities, 3400 BC–2024,
       dated to the year. IntMap REDISTRIBUTES an adaptation (data/hist-clio.js: simplified, BC years made
       astronomical, cut at 1886, less the ground OpenHistoricalMap states 1689–1885), so CC BY 4.0's conditions —
       credit, a link to the licence, and saying that it was changed — are paid here and in the bundle's own `src`.
       scripts/build-hist-clio.mjs holds the citation as a value. */
    /* (hist-border-refine) where a reviewed fact says a historical boundary followed a river or wall, the coarse
       line is redrawn along that feature's OpenStreetMap geometry (data/hist-courses.js) — ODbL 1.0, so credit
       is a condition of redistribution, paid by this row (scripts/build-hist-courses.mjs GOVERNANCE paidBy). */
    /* (coast-snap-detail) where a historical record stops short of the shore, the land left out is drawn under the one
       polity bounding it up to OpenStreetMap's coastline (data/hist-coast-snap.js, the rows of records whose terms allow
       it) — ODbL 1.0, so credit is a condition of redistribution, paid by this row (scripts/build-hist-clio.mjs GOVERNANCE
       paidBy). The land polygons are osmdata.openstreetmap.de's, as @geo-maps/earth-lands-10m 0.6.0 publishes them. */
    {n:'Historical map coastline — OpenStreetMap land polygons, OpenStreetMap contributors (ODbL 1.0)',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Historical boundary courses — OpenStreetMap contributors (ODbL 1.0), reviewed by IntMap',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Belgium–Netherlands boundary treaty, Tractatenblad 2016, 196 n1 and Annex',u:'https://zoek.officielebekendmakingen.nl/trb-2016-196-n1.html',lic:'Published treaty facts and derived geographic coordinates (no annex image reproduced)',credit:true},
    {n:'OpenHistoricalMap — archived U.S. Department of State LSIB v4b, 2012',u:'https://www.openhistoricalmap.org/relation/2921066',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:'India Ministry of External Affairs — Land Boundary Agreement implementation',u:'https://www.mea.gov.in/Uploads/PublicationDocs/25354_scan0006.pdf',lic:'Published treaty facts',credit:true},
    {n:'MLIT Japan — National Land Numerical Information (N03), annual boundary observations',u:'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,cite:'IntMap derives regional coverage from the official editions and cross-checks their common footprint against CShapes and Natural Earth.'},
    {n:'International Boundary Commission — Digital Boundary v1.3',u:'https://www.internationalboundarycommission.org/en/maps-coordinates/coordinates.php',lic:'Open Government Licence – Canada',licUrl:'https://open.canada.ca/en/open-government-licence-canada',credit:true},
    {n:'Hong Kong — Sino-British Joint Declaration and Basic Law',u:'https://www.cmab.gov.hk/en/issues/jd2.htm',lic:'Published treaty and legal facts',credit:true},
    {n:'Cliopatria — Seshat Global History Databank (CC BY 4.0)',u:'https://github.com/Seshat-Global-History-Databank/cliopatria',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* ⚠⚠⚠ (#R689) THE CREDIT #R679 WROTE DOWN AS AN INSTRUCTION AND THEN DID NOT PAY. The
       harvest that produced scripts/histcities/derived-pleiades.mjs put the condition in that
       file's own header — «sources.html must name Pleiades and its contributors» — and 785 rows
       shipped inside data/hist-cities.json with no reader-facing page naming Pleiades anywhere.
       A licence written as prose is addressed to whoever reads the file next, and nothing reads
       it. It is a VALUE now (scripts/histcities/lang.mjs LIC()), and scripts/build-hist-cities.mjs
       refuses to write the record unless this row exists — the string below is compared, so the
       two cannot drift apart. ⚠ THE LICENCE IS READ PER PLACE, NOT PER DATASET: measured
       2026-09-10, 26,971 Pleiades places state CC BY 3.0 «The Contributors», 15,348 the same with
       «The Creators», and exactly one is CC BY-SA 3.0 (Ancient World Mapping Center), which the
       harvest leaves out and counts — so this row can say CC BY 3.0 because that was made true of
       what ships, not because a dataset-wide claim was believed. */
    {n:'Pleiades — a gazetteer of past places (CC BY 3.0)',u:'https://pleiades.stoa.org/credits',lic:'CC BY 3.0',licUrl:'https://creativecommons.org/licenses/by/3.0/',credit:true},
    /* (hist-urban-population) the geocoded city tables of Chandler and Modelski, 3700 BC – AD 2000 — data/hist-urban.json,
       built by scripts/build-hist-urban.mjs, whose GOVERNANCE.paidBy is this row's `n` (compared as a value). CC BY 4.0:
       the credit is the article's citation, doi:10.1038/sdata.2016.34. */
    {n:'Reba, Reitsma & Seto (2016) — historical urban populations, 3700 BC – AD 2000 (CC BY 4.0)',u:'https://doi.org/10.1038/sdata.2016.34',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    /* (geopolitics-layers) the sanctions layer (dl-sanctions) — data/sanctions.json, built by scripts/build-sanctions.mjs from the three
       authorities' own lists. OFAC's is a U.S. Government work (no credit is a condition, the row still names it); the UK list is OGL v3.0
       and the EU list is reused under Decision 2011/833/EU, both of which make the acknowledgement a condition. The UN Security Council's
       list is NOT read: its site grants personal, non-commercial use only (scripts/build-sanctions.mjs says so). */
    {n:'Sanctions — U.S. Treasury OFAC Specially Designated Nationals list (public domain)',u:'https://ofac.treasury.gov/specially-designated-nationals-and-blocked-persons-list-sdn-human-readable-lists',lic:'Public domain (U.S. Government work)',licUrl:'https://www.usa.gov/government-copyright',credit:false},
    {n:'UK Sanctions List — Foreign, Commonwealth & Development Office (Open Government Licence v3.0)',u:'https://www.gov.uk/government/publications/the-uk-sanctions-list',lic:'OGL v3.0',licUrl:'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',credit:true},
    {n:'EU financial sanctions — European Commission consolidated list (FSF, Decision 2011/833/EU)',u:'https://data.europa.eu/data/datasets/consolidated-list-of-persons-groups-and-entities-subject-to-eu-financial-sanctions',lic:'Decision 2011/833/EU',licUrl:'https://eur-lex.europa.eu/eli/dec/2011/833/oj',credit:true},
    /* (geopolitics-layers) the UN votes layer (dl-unvotes) — data/unga-votes/, built by scripts/build-unga-votes.mjs. CC0: no condition; the
       credit is scholarly practice. The UN Digital Library's own file is «Non commercial use» and is not used. */
    {n:'UN General Assembly voting data — Voeten, Strezhnev & Bailey (Harvard Dataverse, CC0 1.0)',u:'https://doi.org/10.7910/DVN/LEJUQZ',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    /* (geopolitics-layers) the border-crossing layer (dl-crossings) — data/border-crossings.json, built by scripts/build-border-crossings.mjs:
       OpenStreetMap's border controls, each given the time zone that contains it (timezone-boundary-builder, ODbL) */
    {n:'Border crossings — OpenStreetMap (barrier=border_control, Overpass API)',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (transit-timetable-reach) the publishers' own timetables — data/transit-<id>.json, built by scripts/build-transit-timetables.mjs; one row per feed, registry in js/transit-feeds.js */
    {n:'Timetables — Administration des transports publics (Luxembourg), CC BY 4.0, data.public.lu',u:'https://data.public.lu/fr/datasets/horaires-et-arrets-des-transport-publics-gtfs/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'Mobility Database — MobilityData (catalogue of open GTFS feeds, CC0 1.0)',u:'https://mobilitydatabase.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:'Transport timetable catalogue metadata — French National Access Point (transport.data.gouv.fr)',u:'https://transport.data.gouv.fr/',lic:'French National Access Point terms',licUrl:'https://doc.transport.data.gouv.fr/le-point-d-acces-national/generalites/mentions-legales-et-conditions-generales-dutilisation',credit:true},
    {n:'Timetables — CTS - Compagnie des Transports Strasbourgeois, Licence Ouverte 2.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/donnees-theoriques-gtfs-et-temps-reel-siri-lite-du-reseau-cts',lic:'Licence Ouverte 2.0',licUrl:'https://www.etalab.gouv.fr/licence-ouverte-open-licence',credit:true},
    {n:'Timetables — STAR (Rennes), ODbL 1.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/versions-des-horaires-theoriques-des-lignes-de-bus-et-de-metro-du-reseau-star-dans-les-formats-gtfs-et-netex-ainsi-que-les-urls-dacces-au-gtfs-rt-1',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Timetables — Toulouse métropole (Tisséo), ODbL 1.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/tisseo-reseau-transport-urbain-toulousain',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:"Timetables — Métropole Nice Côte d'Azur, Licence Ouverte 2.0, data.gouv.fr",u:'https://www.data.gouv.fr/datasets/donnees-statiques-et-dynamiques-du-reseau-de-transport-lignes-dazur',lic:'Licence Ouverte 2.0',licUrl:'https://www.etalab.gouv.fr/licence-ouverte-open-licence',credit:true},
    {n:'Timetables — Région Sud — Provence-Alpes-Côte d’Azur, Licence Ouverte 2.0, transport.data.gouv.fr',u:'https://transport.data.gouv.fr/resources/83990',lic:'Licence Ouverte 2.0',licUrl:'https://www.data.gouv.fr/pages/legal/licences/etalab-2.0',credit:true},
    {n:'Timetables — Nantes Métropole (Naolib), Licence Ouverte 2.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/reseau-de-transports-collectifs-naolib',lic:'Licence Ouverte 2.0',licUrl:'https://www.etalab.gouv.fr/licence-ouverte-open-licence',credit:true},
    {n:'Timetables — Montpellier Méditerranée Métropole (TaM), ODbL 1.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/offre-de-transport-tam-en-temps-reel-gtfs-rt-urbain-et-suburbain',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:"Timetables — Syndicat Mixte des Mobilités de l'Aire Grenobloise (TAG), ODbL 1.0, data.gouv.fr",u:'https://www.data.gouv.fr/datasets/horaires-theoriques-du-reseau-tag',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    {n:'Timetables — Compagnie des Autobus de Monaco, Licence Ouverte 2.0, data.gouv.fr',u:'https://www.data.gouv.fr/datasets/gtfs-3',lic:'Licence Ouverte 2.0',licUrl:'https://www.etalab.gouv.fr/licence-ouverte-open-licence',credit:true},
    {n:'Timetables — Entur AS (Ruter), NLOD, entur.org',u:'https://developer.entur.org/stops-and-timetable-data',lic:'NLOD 2.0',licUrl:'https://data.norge.no/nlod/en/2.0',credit:true},
    {n:'Timetables — Entur AS (AtB), NLOD, entur.org',u:'https://developer.entur.org/stops-and-timetable-data',lic:'NLOD 2.0',licUrl:'https://data.norge.no/nlod/en/2.0',credit:true},
    {n:'Timetables — Entur AS (Kolumbus), NLOD, entur.org',u:'https://developer.entur.org/stops-and-timetable-data',lic:'NLOD 2.0',licUrl:'https://data.norge.no/nlod/en/2.0',credit:true},
    {n:'Timetables — 富山地方鉄道 (Toyama Chiho Railway), CC0 1.0, gtfs-data.jp',u:'https://gtfs-data.jp/search?target_feed=chitetsu/chitetsubus',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/deed.ja',credit:false},
    {n:'Time zone boundaries — timezone-boundary-builder (ODbL, built from OpenStreetMap)',u:'https://github.com/evansiroky/timezone-boundary-builder',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true},
    /* (#R518 borders, #R530 subdivisions) ONE ORGANISATION, ONE ROW. Both sets the map draws come
       from OHM — the day-exact borders of 1689-1885 (data/hist-borders.js, widened from 1850 by
       #R690) and the first-level
       subdivisions of whatever year the clock shows (data/hist-admin1.js, baked from OHM's dated
       admin_level 3–4 relations, with data/hist-admin2.js at 5–6 and, since #R719,
       data/hist-admin3.js at 7) — so two rows meant the same name carrying two licences.
       ⚠ THE LICENCE IS CC0 1.0, NOT ODbL. Measured 2026-09-07: openhistoricalmap.org/copyright
       says the project is «dedicated to the public domain», and every Overpass response says «The
       data is made available under CC0». Naming it is provenance, not the terms — the row is here
       because the map draws this data. ⚠ (#R604) IT IS ALSO THE TILE SERVER. The era subdivision
       LINE is no longer drawn from the bundle at all — it comes from OHM's own vector tiles
       (vtiles.openhistoricalmap.org, same project, same CC0), date-filtered per frame, because a
       bundle has one resolution and a map has twenty (伊豆国: 2,800 vertices upstream, 29 in the
       bundle). One row still, because it is one source under one licence; the bundles remain the
       nine-language labels and the answer to a click.
       ⚠ THE SUBDIVISION COVERAGE IS PARTIAL and the description says so instead of filling it in.
       It is partial in a way that varies by CENTURY: measured on a 160-tile z5 sweep 2026-09-10,
       dated admin_level≥3 segments in force number 936 in year 1 and 8,341 in 1900, touching 14 and
       66 of those tiles. The older the date, the more regional the record — so a country drawn with
       no subdivision line in a past year is one the record is still silent about, not one that had
       no subdivisions. */
    {n:'OpenHistoricalMap (CC0 1.0)',u:'https://www.openhistoricalmap.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    /* ⚠ (#R669) AND WHERE OHM IS SILENT, THE MAP SAYS WHOSE RECORD IT USED INSTEAD. Measured
       2026-09-10, OHM holds 53 of the 68 classical provinces of Japan and no relation at all for
       the other fifteen — 陸奥 出羽 信濃 越後 上野 下野 美濃 飛騨 若狭 越前 加賀 能登 越中 佐渡
       隠岐, the whole of 東山道 and 北陸道 (OSM proper holds 53 too, and their union is 54). The two
       datasets that hold all 68 are CC BY-NC and cannot be shipped from a public repository, so
       IntMap DERIVES those fifteen itself (scripts/build-hist-kuni.mjs): the extent is vectorised
       from a CC0 raster of province codes at web-mercator zoom 10 (~112 m a cell, finer than the
       281 m OHM draws 伊豆国 with), and the names come from Wikidata, also CC0.
       ⚠ TWO ROWS, BECAUSE THEY ARE TWO PUBLISHERS. The derivation is IntMap's; the records are
       theirs, and a derived work still says whose. */
    {n:'令制国 raster — Asukana/Ryoseikoku (CC0 1.0)',u:'https://github.com/Asukana/Ryoseikoku_20230626_TSV',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    {n:'Wikidata (CC0 1.0)',u:'https://www.wikidata.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    /* ⚠⚠ (#R719) AND THE SECOND PLACE OHM IS SILENT IS MOST OF THE WORLD. Measured 2026-09-15 on a
       0.25° land grid: the shipped subdivisions cover 46.8% of the world's land in 1900, with 68
       countries at zero and 38 answered only in part. OHM has no more to give — the bundles ship
       99.5% of what its Overpass holds at admin_level 3–6, and 42 countries have no administrative
       relation at ANY level from 3 to 8. So data/hist-admin-fill.js carries the units that STILL
       STAND, back only as far as three records agree they may go: Natural Earth's outlines (public
       domain, read from the copy already in the tree), the inception Wikidata STATES for that
       unit's ISO 3166-2 code, and the era borders IntMap already draws. A country enters whole or
       not at all, and a unit is withheld on any span where its ground straddled two polities of
       that era, or where the OHM record already answers. Both publishers have a row above; the
       derivation is IntMap's and the map draws these lines in the derived style, not OHM's. */
    /* ⚠⚠ (hist-coverage-depth) AND WHERE A PUBLISHER SURVEYED AND DATED THE UNITS, THE MAP DRAWS THEIR
       RECORD — NOT A DERIVATION. data/hist-admin-surveys.js (open licences) and
       data/hist-admin-surveys-nc.js (non-commercial, kept apart as data/cshapes.js is) carry
       first-level units that national and research atlases state with their own dates, where
       OpenHistoricalMap holds none (scripts/build-hist-admin-surveys.mjs; one harvester per
       publisher in scripts/histsurveys/). ONE ROW PER PUBLISHER, because each is its own licence:
       the values below are the harvesters' own `SOURCE` (licence, its URL, the citation the
       publisher asks for), not a sentence written here. `credit` is true where naming the source is
       a condition (CC BY, the Open Government Licence – Canada, CC BY-NC-SA); RISTAT's CC0 carries
       a REQUEST for attribution, which is not a condition, and its citation is given anyway. */
    {n:'Natural Resources Canada — Territorial Evolution, 1867 to 2003 (Open Government Licence – Canada)',u:'https://open.canada.ca/data/en/dataset/e88ce995-b69a-4595-a752-bb06b061b5a3',lic:'Open Government Licence - Canada',licUrl:'https://open.canada.ca/en/open-government-licence-canada',credit:true,
     cite:'Natural Resources Canada, Territorial Evolution of Canada, 1867 to 2003. Contains information licensed under the Open Government Licence – Canada.'},
    {n:'Virtual Shanghai (ENP-China Project) — Provinces in Republican China, 1912-1949 (CC0 1.0)',u:'https://www.virtualshanghai.net/Maps/Base?ID=2210',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false,
     cite:'Christian Henriot (author), Pierre-Henri Dubois (cartographer), Provinces in Republican China, Virtual Shanghai / ENP-China Project, https://www.virtualshanghai.net/Maps/Base?ID=2210.'},
    {n:'Electronic Repository of Russian Historical Statistics (RISTAT) — Russian Empire Historical GIS Maps, 1897 (CC0 1.0)',u:'https://doi.org/10.34894/NQOASN',lic:'CC0 1.0 with a request for attribution',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false,
     cite:'Electronic Repository of Russian Historical Statistics, 18th - 21st centuries, https://ristat.org/, Version I (2020): Russian Empire Historical GIS Maps (1897). DataverseNL, https://doi.org/10.34894/NQOASN.'},
    {n:'Historical Map of Russia (Rusmap) — historical governorates (ODbL 1.0)',u:'https://rusmap.org/data/',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'Historical Map of Russia, rusmap.org. Selected administrative outlines.'},
    {n:'Transcultural Empire project — first-level subdivisions of the RSFSR in the 1926 census (CC BY 4.0)',u:'https://doi.org/10.11588/data/10064',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Sablin, Ivan; Zhidkov, Gleb; et al., Transcultural Empire: GIS of the 1897 and 1926 censuses, heiDATA, https://doi.org/10.11588/data/10064. Licensed under Creative Commons Attribution 4.0 International.'},
    {n:'Victor Gay, TRF-GIS — Départements of metropolitan France, 1870–1940 (CC BY 4.0)',u:'https://doi.org/10.7910/DVN/ULQYM5',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Gay, Victor. 2021. TRF-GIS Départements (1870–1940). Harvard Dataverse, https://doi.org/10.7910/DVN/ULQYM5; Gay, Victor. 2021. Mapping the Third Republic. A Geographic Information System of France (1870–1940). Historical Methods. Reprojected to WGS84 and simplified by IntMap.'},
    {n:'Nejjar (University of Oxford) — Palestine 1896 and Syria and Lebanon 1926 administrative boundaries (CC0 1.0)',u:'https://doi.org/10.7910/DVN/YOHIFN',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false,
     cite:'Nejjar. Palestine administrative boundaries 1896 (doi:10.7910/DVN/YOHIFN) and Syria and Lebanon administrative boundaries 1926 (doi:10.7910/DVN/ZDC06B). Harvard Dataverse, 2024.'},
    {n:'HGIS de las Indias (Werner Stangl, University of Graz) — Territorial gazetteer for Spanish America, 1701-1808',u:'https://doi.org/10.7910/DVN/YPEU5E',lic:'CC BY-NC-SA 4.0',licUrl:'https://creativecommons.org/licenses/by-nc-sa/4.0/',credit:true,
     cite:'Stangl, Werner, 2019, "Data: Territorial gazetteer for Spanish America, 1701-1808", https://doi.org/10.7910/DVN/YPEU5E, Harvard Dataverse, V4. Werner Stangl (ed.), HGIS de las Indias (2015ff.).'},
    {n:'Carl Müller-Crepon (LSE) — Colonial administrative units of Sub-Saharan Africa, 1895–1964 (CC0 1.0; frames after CShapes 2.0, CC BY-NC-SA 4.0)',u:'https://doi.org/10.7910/DVN/9JI06R',lic:'CC0 1.0 (outer frames follow CShapes 2.0, CC BY-NC-SA 4.0)',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:true,
     cite:'Müller-Crepon, Carl. Replication Data for: Ethnic Geography and the Colonial Design of Administrative Units in Sub-Saharan Africa. Harvard Dataverse, doi:10.7910/DVN/9JI06R (CC0 1.0). Comparative Political Studies.'},
    {n:'Pelagios MAGIS — Pleiades Regions (Roman provinces digitised by Pedar Foss from the Barrington Atlas; CC BY) with Pleiades (CC BY 3.0)',u:'https://github.com/pelagios/magis-pleiades-regions',lic:'CC BY (version not stated by the publisher)',licUrl:'https://github.com/pelagios/magis-pleiades-regions#readme',credit:true,
     cite:'Copyright AWMC & Foss, CC-BY (Pelagios MAGIS, Pleiades Regions); dates and names from Pleiades, https://pleiades.stoa.org/ (CC BY 3.0).'},
    {n:'Ancient World Mapping Center — Roman Republic, 60 BCE (ODbL 1.0)',u:'https://services1.arcgis.com/GWbDzXVIBphv2Dgx/ArcGIS/rest/services/Roman_Empire_Cultural_Shapefiles/FeatureServer/26',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'Ancient World Mapping Center, UNC-Chapel Hill, Roman Empire Cultural Shapefiles, layer 26; derived from the Barrington Atlas and OpenStreetMap. IntMap selected the historically attested provincial jurisdictions, joined Sardinia and Corsica, and simplified the boundaries at overview zoom. The adapted database is available under the same licence.'},
    {n:'Belgian State Archives — 1374 charters of Brabant',u:'https://agatha.arch.be/en/data/ead/BE-A0524_706148_703158',credit:false,
     cite:'Belgian State Archives, charters and cartularies of the dukes of Brabant. Used for the historical title presented on the map.'},
    {n:'Oostindiër and Stapel — Fiscal quarters of Brabant in 1374 (CC BY-SA 4.0)',u:'https://doi.org/10.34894/UWMSLX',lic:'CC BY-SA 4.0',licUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:true,
     cite:'Oostindiër and Stapel, Duchy of Brabant GIS Collection, V4, and Demographic Shifts and the Politics of Taxation in the Making of Fifteenth-Century Brabant, Figure 5.1. IntMap joins the source polygons by their 1374 assignments and simplifies the overview. Derived forms are available under the same licence.'},
    {n:'Gay, Gobbi and Goñi — Généralités and associated territories of France in 1789 (CC BY 4.0)',u:'https://doi.org/10.7910/DVN/T8UXHK',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Gay, Gobbi and Goñi, Bailliages in 1789 France, V2; The Atlas of Local Jurisdictions of Ancien Régime France, Appendix Figure A2. IntMap combines the authors’ bailiwick outlines by their généralité assignment, reprojects them and simplifies the boundaries at overview zoom.'},
    /* ⚠⚠ (hist-reconstruction) AND WHERE NO RECORD STATES THE UNITS AT ALL, INTMAP RECONSTRUCTS THEM FROM CITED
       FACTS — data/hist-admin-recon.js: a unit on a span is a union of finer units whose lines are the historical
       ones, and every membership carries its source (docs/HIST-RECONSTRUCTION.md; the facts are the dossiers in
       scripts/histrecon/dossiers/ and the Meiji tables in scripts/histrecon/). One row per atom set it draws from
       (Natural Earth and RISTAT have their rows above), and one for the dossiers themselves. */
    {n:'IntMap — reconstructed historical first-level divisions: dossiers of cited facts',u:'https://github.com/rwmqx7dwb5-arch/IntMap/tree/main/scripts/histrecon',credit:false,
     cite:'IntMap, reconstructed historical divisions — one cited fact per membership (scripts/histrecon/dossiers and scripts/histrecon/meiji-prefectures.json); method in docs/HIST-RECONSTRUCTION.md.'},
    {n:'MLIT Japan — National Land Numerical Information (N03), dated administrative boundaries',u:'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html',lic:'国土数値情報ダウンロードサービスコンテンツ利用規約（旧国土情報利用約款準拠版・商用可）',licUrl:'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html',credit:true,
     cite:'国土交通省「国土数値情報（行政区域データ N03・2000年10月1日時点）」をIntMapが加工。原典の位置・時点に誤差があり、測量・証明には使用できません。'},
    {n:'Nakatsugawa City — Yamaguchi district history',u:'https://www.city.nakatsugawa.lg.jp/soshikikarasagasu/yamaguchi/local/1152.html',cite:'The city dates the transfer of Yamaguchi from Nagano to Nakatsugawa in Gifu. Only the fact and its date are used.'},
    {n:'ISO 3166-2 change history — iso3166-updates (MIT)',u:'https://github.com/amckenna41/iso3166-updates',lic:'MIT',licUrl:'https://github.com/amckenna41/iso3166-updates/blob/main/LICENSE',credit:true,
     cite:'ISO 3166-2 changes as collected from the ISO Online Browsing Platform and newsletters by iso3166-updates (A. McKenna). IntMap reads only the date and wording of each change to decide from when each country’s present subdivisions are tracked (data/hist-admin-continuity.json).'},
    {n:'国土交通省 国土数値情報 行政区域データ（N03・1920 年 1 月 1 日時点）— 明治の府県の復元の部品',u:'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2015.html',lic:'国土数値情報ダウンロードサイトコンテンツ利用規約（旧国土情報利用約款準拠版）',licUrl:'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html',credit:true,
     cite:'出典：国土数値情報（行政区域データ N03, 1920年（大正9年）1月1日時点）（国土交通省）を加工して作成。'},
    {n:'Emre Amasyalı (McGill University) — Ottoman Anatolia Schooling HGIS: kaza boundaries c. 1893 (CC BY 4.0), parts of the reconstructed Ottoman provinces',u:'https://github.com/emreamasyali/ottoman-anatolia-schooling-hgis',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Amasyalı, Emre. 2020. Ottoman Anatolia Schooling HGIS Dataset [Data set]. McGill University. Kaza boundaries traced from R. Huber\'s 1899 map; IntMap removed the part of each kaza that lies at sea (a georeferencing offset of the tracing) and unions the kazas into provinces.'},
    {n:'Geoscience Australia — Australia’s Land Borders',u:'https://services.ga.gov.au/gis/rest/services/AustraliasLandBorders/MapServer/2',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'© Commonwealth of Australia (Geoscience Australia) 2021. Simplified reference paths for identifying reviewed colonial frontiers of New South Wales and Victoria.'},
    {n:'NSW Spatial Services — NSW Administrative Boundaries: County, parts of the reconstructed colonial counties',u:'https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Administrative_Boundaries_Theme/FeatureServer/11',lic:'CC BY 4.0',licUrl:'https://www.spatial.nsw.gov.au/copyright',credit:true,
     cite:'© State of New South Wales (Spatial Services, Department of Customer Service NSW), NSW Administrative Boundaries Theme — County, retrieved 2026-12-02.'},
    {n:'the LIST (State of Tasmania) — ASSIST Land Districts, parts of the reconstructed colonial counties',u:'https://services.thelist.tas.gov.au/arcgis/rest/services/Public/CadastreAndAdministrative/MapServer/22',lic:'CC BY 3.0 AU',licUrl:'https://creativecommons.org/licenses/by/3.0/au/',credit:true,
     cite:'© State of Tasmania, the LIST — ASSIST Land Districts, retrieved 2026-12-03.'},
    {n:'athomas3_UOM — Counties of Victoria (ArcGIS Online)',u:'https://services6.arcgis.com/wNUCgbZ3TmLukLnT/arcgis/rest/services/Counties_of_Victoria_WFL1/FeatureServer/0',lic:'unknown',licUrl:'https://www.arcgis.com/home/item.html?id=7fa4ac730d1746c4bc45ea5741ec891a',credit:true,
     cite:'athomas3_UOM, Counties of Victoria (ArcGIS Online item 7fa4ac730d1746c4bc45ea5741ec891a), uploaded 2024-01-10 and fetched 2026-12-03. IntMap compared the polygons with parish records and a historical map. The item does not give the date or method of the boundary survey.'},
    {n:'geoBoundaries (William & Mary geoLab) — national boundary datasets used as parts of the reconstructed historical divisions',u:'https://www.geoboundaries.org/',lic:'per dataset — public domain, CC0, CC BY, CC BY IGO, ODbL 1.0 or CC BY-SA, as each publisher states',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/scripts/histrecon/atoms/geoboundaries-manifest.json',credit:true,
     cite:'Runfola, D. et al. (2020) geoBoundaries: A global database of political administrative boundaries. PLoS ONE 15(4): e0231866. Each dataset credits its original publisher (national statistics offices, OCHA, GRID3, OpenStreetMap contributors …) under its own licence — listed in scripts/histrecon/atoms/geoboundaries-manifest.json and in each reconstructed record; records derived from ODbL or CC BY-SA datasets are offered under that licence (LICENSE §5).'},
    {n:'IntMap — Chishima district data',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-east-asia-a2.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'© OpenStreetMap contributors and Wambacher, via geoBoundaries. Individual CODH-derived southern county records are offered under CC BY-SA 4.0. Historical districts and sources assembled by IntMap. / 千島の郡と典拠はIntMapが復元。'},
    {n:'IntMap — Chishima village data',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-east-asia-a3.js',lic:'CC BY-SA 4.0',licUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:true,
     cite:'CODH, Historical Administrative Areas Dataset Beta. Historical villages and sources assembled by IntMap. / 「歴史的行政区域データセットβ版」（CODH作成）からIntMapが千島の村を抽出。'},
    {n:'IntMap — southern Karafuto subprefecture and district data',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-karafuto-a2.js',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'IntMap digitized the official Karafuto chart. Selected physical coastlines © OpenStreetMap contributors. / 樺太庁の原図からIntMapが支庁・郡を図化。一部の実海岸はOpenStreetMap提供。'},
    {n:'IntMap — southern Karafuto village data',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-karafuto-a3.js',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'IntMap digitized the official Karafuto chart and checked the village jurisdictions. Selected physical coastlines © OpenStreetMap contributors. / 樺太庁の原図と法令からIntMapが村を図化。一部の実海岸はOpenStreetMap提供。'},
    {n:'IntMap — Western Australia road district data (colony)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-a1.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'Government maps and gazettes, IntMap reconstructions, and Geoscience Australia’s 1988 shoreline for Minilya (CC BY 4.0). / 西豪州の官製図・官報、IntMapの復元、ミニリャの海岸は豪州地球科学庁の1988年データ（CC BY 4.0）。'},
    {n:'IntMap — Western Australia road district and municipal data (state)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-a2.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'Government maps and gazettes, IntMap reconstructions, and Geoscience Australia’s 1988 shoreline for Minilya (CC BY 4.0). / 西豪州の官製図・官報、IntMapの復元、ミニリャの海岸は豪州地球科学庁の1988年データ（CC BY 4.0）。'},
    {n:'State Library of Western Australia — Western Australia Road Board Districts, 1 March 1905',u:'https://purl.slwa.wa.gov.au/slwa_b2158771_2',
     cite:'Western Australia Department of Lands and Surveys, Western Australia Road Board Districts as at 1 March 1905. IntMap registered selected district outlines from the government map and cited the official gazette behind each effective date.'},
    {n:'State Library of Western Australia — Handy street directory of Perth and suburbs, c.1918',u:'https://purl.slwa.wa.gov.au/slwa_b1631345_1.pdf?force=#page=43',
     cite:'Printed page 41, cadastral plan showing the former gazetted limits used to register the South Perth outline.'},
    {n:'Western Australia — Municipal Boundary Amendment Register',u:'https://www.boundaries.wa.gov.au/sites/default/files/documents/2011/reports/2011_municipal_boundary_amendment_register_web.pdf'},
    {n:'Geoscience Australia — Digital Earth Australia Coastlines (1988)',u:'https://www.dea.ga.gov.au/products/dea-coastlines',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Geoscience Australia, Digital Earth Australia Coastlines (1988), CC BY 4.0. IntMap selected the mean sea level shoreline as a geographic proxy for the Minilya road district’s physical coast.'},
    {n:'IntMap — Kimberley road district data (colony)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-kimberley-a1.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'Historical government gazettes and the 1898 road district map for legal limits, with Geoscience Australia’s GEODATA COAST 100K 2004 as the shoreline proxy (CC BY 4.0). / 官報と1898年道路区図の法定界。海岸は豪州地球科学庁のGEODATA COAST 100K 2004で近似（CC BY 4.0）。'},
    {n:'IntMap — Kimberley road district data (state)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-kimberley-a2.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'Historical government gazettes and the 1898 road district map for legal limits, with Geoscience Australia’s GEODATA COAST 100K 2004 as the shoreline proxy (CC BY 4.0). / 官報と1898年道路区図の法定界。海岸は豪州地球科学庁のGEODATA COAST 100K 2004で近似（CC BY 4.0）。'},
    {n:'State Library of Western Australia — Western Australia road district map, 1898',u:'https://purl.slwa.wa.gov.au/slwa_b1785522_3',
     cite:'Western Australia Department of Lands and Surveys, 1898 road district map. IntMap checked the Kimberley lines and names against the gazettes and digitised the approximate northern and western limits of Nullagine. / 西オーストラリア州土地測量局の1898年道路区図。キンバリーの線と名称を官報と照合し、ヌラジンの北境・西境の概略を転記しました。'},
    {n:'Geoscience Australia — GEODATA COAST 100K 2004',u:'https://ecat.ga.gov.au/geonetwork/srv/api/records/a05f7892-eae3-7506-e044-00144fdd4fa6',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true,
     cite:'Geoscience Australia, GEODATA COAST 100K 2004, CC BY 4.0. IntMap clips the Western Australia land and island geometry to the historical legal limits. / 豪州地球科学庁の海岸データ（CC BY 4.0）。歴史上の法定界で西オーストラリアの陸地と島の図形を切り出しました。'},
    {n:'IntMap — Nullagine and Bamboo road district data (colony)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-nullagine-a1.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'IntMap reconstruction from Western Australian gazettes, the 1898 government map and Landgate survey controls. Bamboo uses the Geoscience Australia mainland shoreline (CC BY 4.0). / 西豪州官報、1898年官製図とランドゲートの測量点に基づくIntMapの復元。バンブーの本土海岸は豪州地球科学庁のデータ（CC BY 4.0）を使用。'},
    {n:'IntMap — Nullagine and Bamboo road district data (state)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/data/hist-admin-recon-western-australia-nullagine-a2.js',lic:'Per component',licUrl:'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/docs/HIST-RECONSTRUCTION.md',credit:true,
     cite:'The gazetted outlines of Nullagine and Bamboo continue at the state tier from federation until the 1904 boundary amendment. Bamboo uses the Geoscience Australia mainland shoreline (CC BY 4.0). / ヌラジンとバンブーの道路区は連邦成立後、1904年の境界改定まで州の下に続きます。バンブーの本土海岸は豪州地球科学庁のデータ（CC BY 4.0）を使用。'},
    {n:'Western Australia Government Gazette — Bamboo district creation, 4 September 1896',u:'https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1896_046.pdf/%24FILE/Gg1896_046.pdf?OpenElement=#page=9',
     cite:'Page 1477 establishes Bamboo and defines its boundaries, including the parallel through Mount Edgar. / 1477頁にバンブー道路区の設置と、マウント・エドガーを通る緯線を含む境界が公示されています。'},
    {n:'Western Australia Government Gazette — Nullagine district creation, 8 July 1898',u:'https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1898_039.pdf/%24FILE/Gg1898_039.pdf?OpenElement=#page=27',
     cite:'Page 1993 describes the founding boundaries and names the Tropic of Capricorn as the southern limit. / 1993頁に道路区の設置と境界が公示され、南境に南回帰線が指定されています。'},
    {n:'Western Australia Government Gazette — Nullagine boundary amendment, 18 March 1904',u:'https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1904_016a.pdf/%24FILE/Gg1904_016a.pdf?OpenElement=#page=13',
     cite:'Page 763, Schedule 3, describes the revised boundary. / 763頁の第3附表に改定後の境界が記載されています。'},
    {n:'Western Australian Letters Patent — colonial limits, 25 August 1890',u:'https://www.foundingdocs.gov.au/resources/transcripts/wa9_doc_1890.pdf#page=1',
     cite:'Section II specifies the 129° E colonial meridian used for the eastern boundary. / 第2条に東境の根拠となる東経129度の植民地境界が記載されています。'},
    {n:'U.S. Naval Observatory — Circular 179, IAU 2006 mean obliquity',u:'https://aa.usno.navy.mil/downloads/Circular_179.pdf',
     cite:'Equation 5.12 gives the mean obliquity used to approximate the Tropic of Capricorn on 31 December 1898. / 式5.12の平均黄道傾斜角で、1898年12月31日の南回帰線の緯度を近似しました。'},
    {n:'OpenStreetMap contributors — selected physical coastlines',u:'https://www.openstreetmap.org/copyright',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'© OpenStreetMap contributors, ODbL 1.0. The Chishima and southern Karafuto dataset records identify their retained coastline editions and historic administrative sources.'},
    {n:'geoBoundaries RUS ADM2 — OpenStreetMap contributors and Wambacher',u:'https://github.com/wmgeolab/geoBoundaries/blob/9469f09/releaseData/gbOpen/RUS/ADM2/geoBoundaries-RUS-ADM2.geojson',lic:'ODbL 1.0',licUrl:'https://opendatacommons.org/licenses/odbl/1-0/',credit:true,
     cite:'© OpenStreetMap contributors and Wambacher, via geoBoundaries RUS ADM2, release 9469f09. IntMap selected island coastlines and assigned them to historical counties from cited records.'},
    {n:'CODH — Historical Administrative Areas Dataset Beta',u:'https://geoshape.ex.nii.ac.jp/city/',lic:'CC BY-SA 4.0',licUrl:'https://creativecommons.org/licenses/by-sa/4.0/',credit:true,
     cite:'ROIS-DS CODH/NII, Historical Administrative Areas Dataset Beta, DOI 10.20676/00000447. The original sources are the Tsukuba University Yuji Murayama Laboratory transition maps and National Land Numerical Information (N03). Individual municipality GeoJSON editions carry CC BY-SA 4.0. / 筑波大学・村山祐司研究室の行政界変遷地図と国土交通省の国土数値情報が原資料。'},
    {n:'Geospatial Information Authority of Japan — experimental vector tiles (water areas)',u:'https://maps.gsi.go.jp/development/vt_expt.html',lic:'Japan Public Data License 1.0',licUrl:'https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html',credit:true,
     cite:'IntMap processed Geospatial Information Authority of Japan experimental vector tiles (water areas) for the Shana Bay historical shoreline. / 地理院タイル（国土地理院）を加工して作成。'},
    {n:'筑波大学 村山祐司研究室「行政界変遷データベース」',u:'https://giswin.geo.tsukuba.ac.jp/teacher/murayama/data_map.html'},
    {n:'国立国会図書館デジタルコレクション『法令全書 明治9年』太政官布告第2号',u:'https://dl.ndl.go.jp/pid/787956/1/53'},
    {n:'国立国会図書館デジタルコレクション『官報』大正12年・千島の町村制関係告示',u:'https://dl.ndl.go.jp/pid/2955319/1/8'},
    {n:'国立公文書館所蔵『樺太要覧』巻末「樺太全圖」',u:'https://www.digital.archives.go.jp/item/1228954'},
    {n:'拓殖大学図書館所蔵『樺太廳治要覽』（1923年）',u:'https://opac.lib.takushoku-u.ac.jp/kyugaichi/htmls/pages/krf_map.html'},
    {n:'国際日本文化研究センター所蔵『樺太全島新地圖』（1924年、002464618）',u:'https://lapis.nichibun.ac.jp/chizu/map_detail.php?id=002464618'},
    {n:'政府統計の総合窓口（e-Stat）国勢調査 2020 年 小地域（町丁・字等別）境界データ — 明治の府県の復元で旧村を切り分ける部品',u:'https://www.e-stat.go.jp/gis',lic:'政府標準利用規約（第2.0版）',licUrl:'https://www.e-stat.go.jp/terms-of-use',credit:true,
     cite:'出典：政府統計の総合窓口(e-Stat)（https://www.e-stat.go.jp/）「国勢調査 2020年 小地域（町丁・字等別）境界データ」を加工して作成。'},
    /* ⚠⚠⚠ (#R700) THE LICENCE AND THE CITATION ARE VALUES ON THE ROW, NOT A SENTENCE SOMEBODY
       REMEMBERED TO WRITE. CShapes is CC BY-NC-SA 4.0 — attribution is a CONDITION of redistributing
       it, and IntMap redistributes it in the committed data/cshapes.js bundle. This row named the publisher and said nothing about what shipping their record
       costs, which is exactly the shape #R689 measured on Pleiades: the obligation was prose, and
       prose is addressed to whoever reads the file next, who is not a program.
       ⚠ The neighbouring rows carry the licence INSIDE `n` («Wikidata (CC0 1.0)»), and `n` cannot
       take it here: it is the lookup key of the nine `sourceUse` dictionaries in js/locales/pages.*.js,
       so changing it would blank this source's description in nine languages. So the licence and the
       citation are their own fields and `useText` below appends them — one implementation, reaching
       both readers (the in-app dialog and the Sources page) without either of them changing.
       ⚠ NEITHER IS TRANSLATED, and that is not an omission: a licence name and a bibliographic
       reference are spelled the way the publisher spells them, in every language. (What IS shown
       in the reader's language is a licence value that no publisher titled — 「Public domain」 is a
       status, not a name somebody owns; see `licenceName` in js/locales/pages.<code>.js and
       `useText` below.)
       ⚠ scripts/build-cshapes.mjs `--check` holds both equal to its own LIC() value, so this row
       cannot drift from the licence the build declares. */
    {n:'CShapes 2.0 (Schvitz et al., ETH Zürich)',u:'https://icr.ethz.ch/data/cshapes/',
     lic:'CC BY-NC-SA 4.0',
     cite:'Schvitz, Guy, Seraina Rüegger, Luc Girardin, Lars-Erik Cederman, Nils Weidmann, and Kristian Skrede Gleditsch. 2022. "Mapping The International System, 1886-2017: The CShapes 2.0 Dataset." Journal of Conflict Resolution 66(1): 144–61.'},
    {n:'National Land Surveying and Mapping Center (Taiwan) — county and city boundaries',u:'https://data.gov.tw/en/datasets/7442',
     lic:'Open Government Data License, version 1.0 (Taiwan)',licUrl:'https://data.gov.tw/en/license',credit:true,
     cite:'National Land Surveying and Mapping Center, Ministry of the Interior (2020). Direct-controlled municipality, county and city boundaries (TWD97 longitude and latitude), COUNTY_MOI_1090820. IntMap uses the outlines of selected islands in Kinmen and Matsu.'},
    /* ⚠ (#R409) THE MAP NAMED THIS SOURCE AND THIS PAGE DID NOT LIST IT. The two world-war layers
       credit «the documented record, compiled in scripts/wars/» in their MapLibre attribution and
       in their legend, and until this round a reader who followed that credit to the Sources page
       found only CShapes — the outlines, not the dates, the fronts, the operations or the figures.
       The record is ours, it is public, and a source a layer names has to be reachable from here. */
    {n:'IntMap war record (scripts/wars/)',u:'https://github.com/rwmqx7dwb5-arch/IntMap/tree/main/scripts/wars',lic:'IntMap — Personal & Research Use License'},
    /* (time-index-unify) the dated events beside the map's records — World events, the year book — are Wikidata's
       statements (item, the property that dated it, its precision), read at BUILD time by scripts/fetch-world-events.mjs */
    {n:'Dated world events — Wikidata (dates, places, names, descriptions)',u:'https://www.wikidata.org/',lic:'CC0 1.0',licUrl:'https://creativecommons.org/publicdomain/zero/1.0/',credit:false},
    /* (curriculum-sales-kit) the curriculum documents whose unit names curriculum.html quotes, character for character
       (data/curriculum-units.json — its gov.upstreams name these rows as the ones that pay their credit). Both licences make
       credit a condition; the C3 Framework's own statement does not (`attribution:false` there), so it has no row. */
    {n:'文部科学省 — 高等学校学習指導要領（平成30年告示） (Course of Study; unit names quoted on the unit map)',u:'https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_03.pdf',lic:'政府標準利用規約（第2.0版）',licUrl:'https://www.mext.go.jp/b_menu/1351168.htm',credit:true},
    {n:'Department for Education — National curriculum in England, key stage 3 geography and history (unit names quoted on the unit map)',u:'https://www.gov.uk/government/collections/national-curriculum',lic:'Open Government Licence',licUrl:'https://www.nationalarchives.gov.uk/doc/open-government-licence/',credit:true},
    {n:'Maddison Project Database 2020 (Bolt & van Zanden)',u:'https://www.rug.nl/ggdc/historicaldevelopment/maddison/'},
    {n:'World Bank Open Data',u:'https://data.worldbank.org/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/',credit:true},
    {n:'IMF World Economic Outlook',u:'https://www.imf.org/en/Publications/WEO'},
    {n:'WorldPop (University of Southampton)',u:'https://www.worldpop.org/',lic:'CC BY 4.0',licUrl:'https://creativecommons.org/licenses/by/4.0/'},
    {n:'Earth Search STAC catalogue (Element 84 / AWS Open Data)',u:'https://earth-search.aws.element84.com/v1'},
    {n:'Microsoft Planetary Computer STAC catalogue',u:'https://planetarycomputer.microsoft.com/'},
    {n:'NASA CMR-STAC — LP DAAC (NASA EOSDIS)',u:'https://cmr.earthdata.nasa.gov/stac'},
    {n:'British Geological Survey — OGC API',u:'https://ogcapi.bgs.ac.uk/'},
    {n:'Overture Maps Foundation (places, buildings, addresses, divisions, transportation, base — GeoParquet, monthly release)',u:'https://overturemaps.org/',lic:'Stated per record and per theme: CDLA-Permissive-2.0 (places) · ODbL 1.0 (buildings, roads, divisions, base) · CC BY 4.0 (addresses, per country) — read from each row',licUrl:'https://docs.overturemaps.org/attribution/',credit:true},
    {n:'AI provider — OpenAI (Anthropic / Google selectable)',u:'https://openai.com/'}
  ];
  /* ══ ⚠ (#R246) ONE RESOLVER FOR THIS REGISTRY'S DESCRIPTIONS, AND IT LIVES WITH THE REGISTRY ═══
     The `use:{en,jp}` object each entry used to carry is gone: every language's text — English and
     Japanese included — is `sourceUse` in its own js/locales/pages.<code>.js, lazily loaded, which
     is what puts the surface inside scripts/i18n-pages-audit.mjs's universe (it measures each
     language against every string PATH in the ENGLISH document, so with the English text living
     outside that file the de/ru/es translations were uncounted and the total absence of
     fr/ko/zh/zh-Hans read as 100 %). It also takes ~50 kB of prose out of the eager bundle.
     ⚠ THE READER IS HERE, ONCE. The in-app Sources dialog (js/app-body.js) and the reading page
     (js/sources-list.js) had a copy each, and two copies of one lookup is [[recurring-lessons]] G.
     ⚠ The page files are keyed by BCP-47 tag, not by the app's code (`jp`→`ja`, `zh`→`zh-hant`), and
     the tag comes from the registry — which is also what keeps a raw code out of the <script> src. */
  const _pgCode=(l)=>{ try{ return String(IntMapLang.htmlTag(l)||l).toLowerCase(); }catch(_){ return l==='jp'?'ja':l; } };
  const _pgDoc=(l)=>{ try{ const P=window.IntMapPageI18N; return (P&&P.doc&&P.doc(_pgCode(l)))||null; }catch(_){ return null; } };
  /* ⚠ (#R700) AND THE TERMS TRAVEL WITH THE DESCRIPTION. A row that declares `lic` (and optionally
     `cite`) is a row whose upstream makes credit a condition of redistribution, so the licence name
     and the publisher's own citation are appended here — where BOTH readers already are — instead of
     in each of them. Punctuation only: no label is introduced, because a label would be a new
     user-visible word owing nine translations, while a licence name and a bibliographic reference
     are the source's own spelling in every language.
     ⚠ (#729) AND IT DOES NOT SAY IT TWICE. When the mechanism served one row that was moot; now that
     62 rows declare their terms, most of them are rows that have ALWAYS said them in prose — inside
     `n` («Wikidata (CC0 1.0)», «historical-basemaps (aourednik) — GPL-3.0») or inside the description
     itself («…gauge, electrification… (ODbL 1.0)»). MEASURED before this guard existed: 8 of the 63
     lines told the reader the same licence twice, and one told it three times. The value stays on the
     row — that is what a machine reads — and the SENTENCE adds it only where the sentence the reader
     is already getting has not said it. Compared case-insensitively against both halves, because a
     row that writes 「public domain」 in prose and `Public domain` as a value states one fact in two
     spellings, and the reader needs neither of them twice.
     ⚠⚠⚠ AND THE VERSION IS NOT PART OF THE IDENTITY FOR THIS COMPARISON. Measured on the built page:
     matching the WHOLE value left EIGHTEEN of the 63 rows that carry a value saying it twice (37 lines
     would have carried the suffix, 20 now do), because the prose names the licence
     without its number — 「…ライブ取得（ODbL）」 beside a `lic` of 「ODbL 1.0」. So the comparison is on
     the licence's NAME, with a trailing version dropped from the value.
     ⚠ IT STOPS AT A NAME BOUNDARY, and that is the whole reason this is not a substring test: 「CC BY」
     is a prefix of 「CC BY-NC-SA」, so a prose that says CC BY-NC-SA 4.0 would otherwise SWALLOW a value
     of CC BY 4.0 and the reader would be shown the stricter licence in place of the one this row
     actually carries. Hiding terms is a worse failure than repeating them, so the match must end
     where the name ends.
     ⚠⚠ AND 「ALREADY SAID」 IS ASKED IN THE LANGUAGE THE READER IS READING. MEASURED on production
     (sources.html?lang=jp, 2026-09-26): four rows said 「パブリックドメイン」 in their Japanese
     description and were then shown 「— Public domain」 — one fact, twice, in two languages — while
     the English page repeated nothing, because this comparison knew only the English spelling of the
     value. The same four rows did it in all eight non-English languages. The fix is not a list of
     translations of 「public domain」 here: a licence is ONE value with a name per language, and the
     names a value has are `licenceName[value]` in the page documents (js/locales/pages.<code>.js),
     which is where every other reader-language word on this surface already lives. So the question
     is 「does the sentence already name THIS licence, by any name the reader's language or English
     gives it (or the value itself)?」, and the tail, when it is owed, is spoken in the reader's
     language. A value with no `licenceName` entry is a publisher's own title (CC BY 4.0, ODbL 1.0,
     政府標準利用規約 2.0) and is shown as spelled — the absent entry IS that answer, not a gap.
     A language whose document does not name the value falls back to English, key by key, the same
     rule `sourceUse` follows (CONSTITUTION.md §7: IntMap's own words are en + jp). */
  const licenceNames=(lic,lang)=>{ const pick=(l)=>{ const doc=_pgDoc(l); return doc&&doc.licenceName&&doc.licenceName[lic]; };
    const shown=pick(lang)||pick('en')||lic;
    /* the shown name first; then every other name the same value has, so either one counts as said */
    return { shown, all:[...new Set([shown,pick('en')||lic,lic])] }; };
  const useText=(name,lang)=>{ const d=_pgDoc(lang), e=_pgDoc('en');
    const base=(d&&d.sourceUse&&d.sourceUse[name])||(e&&e.sourceUse&&e.sourceUse[name])||'';
    const row=DATA_SOURCES.find(s=>s.n===name);
    if(!row||!row.lic) return base;
    const hay=(name+' '+base).toLowerCase();
    const names=licenceNames(row.lic,lang);
    const named=(value)=>{
      /* the value without its trailing version — 「odbl 1.0」 → 「odbl」, 「cc by-nc-sa 4.0」 → 「cc by-nc-sa」 */
      const stem=String(value).toLowerCase().replace(/[\s-]*v?\d+(\.\d+)*\s*$/,'').trim();
      if(!stem) return false;
      for(let i=hay.indexOf(stem); i>=0; i=hay.indexOf(stem,i+1)){
        const rest=hay.slice(i+stem.length);
        /* a letter or a hyphen after the name means the prose is naming a DIFFERENT licence that
           merely starts the same way (CC BY-NC-SA where the value is CC BY) — unless the hyphen
           opens a VERSION: 「CC-BY-4.0」 is the value 「CC-BY-4.0」 written in its own spelling, and
           treating that hyphen as a longer name had the ECMWF row state it twice in every language */
        if(!/^[a-z]/.test(rest)&&!/^-(?!v?\d)/.test(rest)) return true; }
      return false; };
    const say=!names.all.some(named);
    const tail=(say?names.shown:'')+(row.cite?(say?' · ':'')+row.cite:'');
    if(!tail) return base;
    return (base?base+' — ':'')+tail; };
  /* fetch the English document and the reader's, then call back; already-loaded languages are free */
  const ensureDocs=(lang,cb)=>{ const one=(l)=>{ if(_pgDoc(l)){ cb(); return; }
      const c=_pgCode(l); let ok=false; try{ ok=(IntMapLang.list()||[]).some(r=>String(r.html).toLowerCase()===c); }catch(_){}
      if(!ok) return; const sc=document.createElement('script'); sc.src='./js/locales/pages.'+c+'.js'; sc.async=true; sc.onload=cb; sc.onerror=cb; document.head.appendChild(sc); };
    one('en'); if(_pgCode(lang)!=='en') one(lang); };
  return { dashCards:DEFAULT_DASH_CARDS, dataSources:DATA_SOURCES, useText, ensureDocs };
})();
globalThis.IntMapRefData = IntMapRefData;   /* (module-graph) the compat window: importers get the binding above */
