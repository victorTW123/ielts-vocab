// English Typo Fuzzy Search + Traditional Chinese Homophone / Near-Sound Search
// 100% offline, zero dependencies.

window.FuzzySearch = (function () {
  // Normalized fuzzy pinyin groups (zh/z->z, ch/c->c, sh/s->s, en/eng->en, in/ing->in, an/ang->an)
  // Covers high-frequency Traditional Chinese characters for definitions & phonetic mnemonics.
  const PHONETIC_GROUPS = {
    a: "阿啊呵腌嗄",
    ai: "愛哀挨矮艾礙曖埃癌靄",
    an: "安按案暗岸氨鞍庵昂盎骯",
    ao: "奧澳傲熬凹襖拗",
    ba: "巴把八吧爸拔罷霸芭疤靶壩",
    bai: "白百敗拜擺柏伯掰",
    ban: "班般半辦板版搬扮伴拌頒瓣邦幫綁榜棒旁膀",
    bao: "包保報寶飽抱爆暴薄剝胞堡",
    bei: "北被倍備背杯悲卑碑貝輩焙",
    ben: "本奔笨苯崩蹦繃",
    bi: "比必筆閉避壁幣秘畢鼻碧彼弊逼蔽",
    bian: "變邊便編遍辯辨鞭貶扁匾",
    biao: "表標票飆鏢錶",
    bie: "別憋癟蹩",
    bin: "賓濱冰兵並病餅柄屏彬斌瀕",
    bo: "波播博伯撥勃薄泊脖駁搏玻剝",
    bu: "不步部布補捕怖佈簿",
    ca: "擦拆差查茶察叉插碴岔",
    cai: "才材財彩菜採猜裁蔡踩",
    can: "參餐殘慘燦蠶慚蒼倉藏艙長常場廠唱倡償暢腸嘗",
    cao: "草操曹槽吵超朝潮炒鈔巢抄嘲",
    ce: "測策冊側廁車撤徹扯澈",
    cen: "岑參陳塵臣沉稱趁襯城成程承誠乘懲呈撐澄",
    ci: "次此詞辭刺瓷磁慈賜吃持池遲尺齒赤翅斥熾匙癡",
    cong: "從聰蔥叢匆沖充衝重蟲崇寵",
    cou: "湊抽愁仇籌酬臭丑醜",
    cu: "粗促醋卒簇出初除廚處觸楚儲蓄礎",
    cuan: "竄篡川穿傳船串喘",
    cui: "催脆粹翠摧吹垂錘炊",
    cun: "村存寸春純唇蠢醇",
    cuo: "錯措挫搓撮戳",
    da: "大打達答搭瘩",
    dai: "代帶待袋戴呆貸怠歹逮",
    dan: "單但擔淡蛋彈旦誕膽丹當黨擋檔盪",
    dao: "到道導倒島刀盜稻悼禱",
    de: "的得德",
    dei: "得",
    den: "等登燈鄧瞪凳澄",
    di: "地第底低敵抵遞帝弟迪滴蒂締",
    dian: "點電店典墊殿顛澱奠",
    diao: "調掉釣雕吊叼",
    die: "碟疊跌蝶爹諜",
    din: "定訂頂丁釘鼎盯",
    diu: "丟",
    dong: "動東懂冬洞董凍棟",
    dou: "都斗豆抖逗陡兜",
    du: "度讀獨毒都督渡肚堵賭杜",
    duan: "段斷短端鍛",
    dui: "對隊堆兌",
    dun: "頓盾蹲敦鈍燉",
    duo: "多朵躲奪度踱墮舵",
    e: "餓惡額俄鵝厄遏鄂",
    ei: "欸",
    en: "恩嗯",
    er: "而二兒耳爾餌",
    fa: "發法罰乏伐閥砝",
    fan: "反飯翻煩繁凡犯範販泛番方房放防訪仿芳妨",
    fei: "非飛費肥廢肺沸菲匪",
    fen: "分粉份紛奮憤氛墳焚風封豐峰瘋鋒縫蜂逢奉鳳",
    fo: "佛",
    fou: "否",
    fu: "服福富副負付複復附扶符幅浮腐膚婦父夫膚賦赴覆",
    ga: "咖嘎尬",
    gai: "改該概蓋鈣丐",
    gan: "感幹敢趕甘肝竿剛鋼港綱崗缸",
    gao: "高告搞稿糕膏",
    ge: "個各格歌哥割革隔閣葛鴿",
    gei: "給",
    gen: "跟根更耕梗耿",
    gong: "公工共功攻供宮弓恭貢",
    gou: "夠購構狗溝勾鉤",
    gu: "古故固顧股鼓骨谷估孤姑雇辜",
    gua: "瓜掛刮寡",
    guai: "怪乖拐",
    guan: "關管觀官館慣冠貫光廣逛",
    gui: "貴規歸鬼櫃軌桂跪龜",
    gun: "滾棍",
    guo: "國過果鍋郭裹",
    ha: "哈蛤",
    hai: "海還害孩駭亥",
    han: "漢含寒喊汗旱罕涵韓行航杭",
    hao: "好號豪毫耗浩浩",
    he: "和合河何喝核盒賀荷赫嚇",
    hei: "黑嘿",
    hen: "很恨狠痕衡橫恆亨哼",
    hong: "紅洪宏鴻轟烘虹",
    hou: "後候厚猴喉吼",
    hu: "呼護互戶湖胡虎糊忽弧狐",
    hua: "化話花畫華滑劃",
    huai: "壞懷淮",
    huan: "換環歡還緩喚患幻皇黃荒慌謊晃",
    hui: "會回匯惠灰揮輝毀悔繪慧",
    hun: "婚混魂昏渾",
    huo: "活火或貨獲禍豁夥",
    ji: "機及極基記計紀際濟積激集級急既技寄季己幾跡績繼寂雞肌",
    jia: "家加價假架駕佳夾嘉甲",
    jian: "見間件建簡減檢健漸堅肩監兼踐鑑將講江降獎僵漿",
    jiao: "教交較叫角腳覺焦膠驕郊嬌",
    jie: "解結界接節借階街潔姐皆介屆戒",
    jin: "進近今金緊禁盡僅斤筋精經京景警靜淨境竟鏡競敬勁",
    jiu: "就九久救舊究酒糾",
    ju: "舉局具居句距劇據聚巨拒俱懼",
    juan: "卷捐捲倦",
    jue: "決絕覺掘爵",
    jun: "軍均君俊菌",
    ka: "卡咖喀",
    kai: "開凱慨",
    kan: "看刊砍堪勘康抗慷",
    kao: "考靠烤",
    ke: "可科客課克刻顆殼渴咳",
    ken: "肯懇啃坑",
    kong: "空控恐孔",
    kou: "口扣叩寇",
    ku: "苦庫哭酷枯褲",
    kua: "跨誇垮",
    kuai: "快塊會計筷",
    kuan: "寬款況礦框狂",
    kui: "虧愧潰窺",
    kun: "困昆捆",
    kuo: "擴闊括",
    la: "拉啦辣臘垃圾",
    lai: "來賴萊",
    lan: "藍蘭覽懶爛攔籃浪朗狼廊",
    lao: "老勞牢撈酪",
    le: "了樂勒",
    lei: "類累雷淚蕾",
    len: "冷愣稜",
    li: "理力利立裡歷例離麗禮李粒勵厲隸",
    lia: "倆",
    lian: "連聯練臉戀廉鍊量兩亮良糧涼輛",
    liao: "料聊療遼瞭",
    lie: "列烈裂劣獵",
    lin: "林臨鄰淋琳靈領令另零齡凌",
    liu: "流留六劉柳硫",
    long: "龍隆籠攏",
    lou: "樓漏露陋",
    lu: "路錄陸露爐鹿魯律綠慮履旅",
    luan: "亂卵",
    lue: "略掠",
    lun: "論輪倫",
    luo: "落羅絡洛駱",
    ma: "媽馬嗎碼罵麻瑪",
    mai: "買賣麥邁脈埋",
    man: "滿慢漫曼蠻忙盲茫芒",
    mao: "毛冒貿帽貓矛茂",
    me: "麼",
    mei: "美沒每妹媒梅枚煤眉",
    men: "門們悶夢猛盟蒙",
    mi: "米密秘迷蜜彌謎",
    mian: "面免棉眠勉",
    miao: "秒妙描苗廟",
    mie: "滅蔑",
    min: "民敏皿閩名明命鳴銘",
    miu: "謬",
    mo: "模末莫磨魔默墨膜陌",
    mou: "某謀",
    mu: "目木母幕墓牧慕",
    na: "那拿哪納娜",
    nai: "乃耐奶奈",
    nan: "南難男囊",
    nao: "腦鬧惱",
    ne: "呢",
    nei: "內",
    nen: "嫩能",
    ni: "你尼泥逆匿膩擬妮",
    nian: "年念黏娘釀",
    niao: "鳥尿",
    nie: "捏孽",
    nin: "您寧凝",
    niu: "牛扭鈕",
    nong: "農濃弄",
    nu: "努怒奴女",
    nuan: "暖",
    nue: "虐",
    nuo: "諾挪",
    o: "哦喔",
    ou: "歐偶嘔",
    pa: "怕爬帕啪",
    pai: "派排拍牌",
    pan: "判盤盼攀胖龐旁",
    pao: "跑泡拋砲袍",
    pei: "配培賠陪佩",
    pen: "噴盆朋膨捧碰",
    pi: "批皮疲脾譬匹闢",
    pian: "片偏篇騙便",
    piao: "票漂飄",
    pie: "撇",
    pin: "品貧頻拼平評憑瓶屏",
    po: "破迫坡婆潑頗",
    pou: "剖",
    pu: "普撲鋪僕葡",
    qi: "其起氣期企七器奇啟棄齊妻騎旗豈欺",
    qia: "洽恰卡",
    qian: "前千錢淺簽遷欠謙潛強搶牆槍腔",
    qiao: "橋巧敲悄瞧喬",
    qie: "切且竊茄",
    qin: "親勤侵琴禽情清請輕青慶傾",
    qiu: "求球秋丘",
    qu: "去區取趣曲趨驅屈",
    quan: "全權圈勸泉拳",
    que: "確缺卻雀",
    qun: "群裙",
    ran: "然燃染讓攘",
    rao: "繞擾",
    re: "熱惹",
    ren: "人認任忍仁刃仍扔",
    ri: "日",
    rong: "容融榮熔",
    rou: "肉柔揉",
    ru: "如入乳辱儒",
    ruan: "軟",
    rui: "銳瑞",
    run: "潤",
    ruo: "若弱",
    sa: "撒灑殺沙傻啥紗廈煞",
    sai: "賽塞篩曬",
    san: "三散傘山善單刪杉衫上商傷尚賞",
    sao: "掃騷少燒稍紹哨",
    se: "色澀社設射涉攝捨蛇舍",
    sen: "森身深神申伸審甚慎生聲省勝升盛聖繩",
    si: "思斯司私死四似寺絲撕飼肆師獅施詩失濕十石時實食識史使始市事世勢示視試室適釋飾",
    song: "送松宋聳頌",
    sou: "搜瘦艘收手首守受授售壽獸",
    su: "速素訴蘇俗塑肅宿書輸舒叔熟屬數術樹束述署",
    suan: "算酸刷耍衰摔甩",
    sui: "隨歲雖碎遂水稅睡誰",
    sun: "損孫順瞬純",
    suo: "所鎖縮索說碩",
    ta: "他她它踏塔塌",
    tai: "台臺太態泰抬",
    tan: "談探嘆碳炭貪攤坦湯堂唐糖躺趟",
    tao: "討套逃陶桃淘",
    te: "特",
    ten: "騰疼藤",
    ti: "體提題替梯踢剔",
    tian: "天田填甜添",
    tiao: "條調挑跳",
    tie: "鐵貼帖",
    tin: "聽停庭挺廳",
    tong: "同通統痛童銅筒",
    tou: "頭投透偷",
    tu: "圖土突途徒塗吐兔",
    tuan: "團",
    tui: "推退腿",
    tun: "吞屯",
    tuo: "脫拖託妥拓",
    wa: "挖瓦娃蛙哇",
    wai: "外歪",
    wan: "萬完晚玩灣碗挽頑王望網忘往旺汪",
    wei: "為位委維微未衛味危威圍偉尾慰胃偽",
    wen: "文問穩溫聞吻翁",
    wo: "我握窩臥",
    wu: "無五物務武屋舞誤污汙惡悟霧",
    xi: "西系係細息希習吸喜洗戲席昔稀悉襲",
    xia: "下夏嚇狹暇瞎",
    xian: "現先線限顯險鮮縣獻閒賢銜想向像項象鄉香享詳箱",
    xiao: "小笑效校消銷曉削",
    xie: "寫些謝協鞋斜脅械洩",
    xin: "心新信辛薪欣行形型性興星幸醒姓",
    xiu: "修休秀袖臭朽",
    xu: "需許續序虛徐蓄敘",
    xuan: "選宣旋懸",
    xue: "學雪血削",
    xun: "訊訓尋巡迅循",
    ya: "壓亞牙雅押鴨呀",
    yan: "研言嚴演驗眼延沿煙鹽顏炎岩燕樣陽養洋央揚羊氧",
    yao: "要藥搖遙腰咬邀耀",
    ye: "也業夜葉頁野爺液",
    yi: "一以已意義易醫依移異疑益藝億遺儀譯抑疫",
    yin: "因音引印銀隱飲應營影英迎硬贏",
    yo: "唷",
    yong: "用永擁勇湧泳",
    you: "有又由優遊友油右幼誘猶",
    yu: "於與語育預遇餘魚雨宇玉欲域愈",
    yuan: "原元員園遠願院源援",
    yue: "月約越閱樂躍",
    yun: "運雲允勻蘊",
    za: "雜砸扎紮炸詐",
    zai: "在再載災宰摘窄債寨",
    zan: "贊讚暫站戰占佔展斬張章長掌丈帳障",
    zao: "早造遭焦燥棗招找照兆趙著召罩",
    ze: "則責擇澤這者著折哲遮",
    zen: "怎真針珍震鎮陣爭正政整證鄭掙徵",
    zi: "自字子資紫仔姿滋之知織枝直職值殖植指止只旨紙至志致制製治質秩置智滯",
    zong: "總宗綜蹤中終忠鐘種重眾",
    zou: "走奏周週洲州舟軸",
    zu: "組族足祖阻租主住注註助著柱築駐豬諸竹逐",
    zuan: "鑽轉專磚賺撰",
    zui: "最罪嘴醉追墜",
    zun: "尊遵準",
    zuo: "做作坐座左佐昨琢啄濁酌桌捉卓拙灼著茁"
  };

  // Build reverse char -> normalized fuzzy pinyin map
  const charToPinyin = new Map();
  Object.entries(PHONETIC_GROUPS).forEach(([syllable, chars]) => {
    for (const ch of chars) {
      if (!charToPinyin.has(ch)) {
        charToPinyin.set(ch, syllable);
      }
    }
  });

  function hasChinese(str) {
    return /[\u4e00-\u9fff]/.test(str);
  }

  // Convert Chinese string into array of normalized syllables (non-Chinese chars kept as-is if alphanumeric)
  function toPinyinTokens(str) {
    const tokens = [];
    for (const ch of str) {
      if (/[\u4e00-\u9fff]/.test(ch)) {
        tokens.push(charToPinyin.get(ch) || ch);
      }
    }
    return tokens;
  }

  // Soften n/l and f/h confusions for near-sound Chinese matching
  function softenSyllable(s) {
    return s.replace(/^n/, "l").replace(/^f/, "h");
  }

  function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    let prev = new Array(n + 1);
    let curr = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      curr[0] = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      [prev, curr] = [curr, prev];
    }
    return prev[n];
  }

  // Compute English fuzzy similarity score in [0, 1]
  function englishFuzzyScore(query, target) {
    const q = query.toLowerCase().trim();
    const t = target.toLowerCase().trim();
    if (!q || !t) return 0;

    // Compare against full string and individual words in phrases
    const parts = t.includes(" ") ? [t, ...t.split(/\s+/)] : [t];
    let best = 0;
    for (const part of parts) {
      const maxLen = Math.max(q.length, part.length);
      if (maxLen < 3) continue;
      const dist = levenshtein(q, part);
      const sim = 1 - dist / maxLen;
      // Allow typos: dist <= 2 for len >= 5, dist <= 1 for len >= 3, or high similarity
      if ((maxLen >= 5 && dist <= 2) || (maxLen >= 3 && dist <= 1) || sim >= 0.65) {
        if (sim > best) best = sim;
      }
    }
    return best;
  }

  // Compute Chinese homophone / near-sound match score in [0, 1]
  function chinesePhoneticScore(query, targetText) {
    const qTokens = toPinyinTokens(query);
    const tTokens = toPinyinTokens(targetText);
    if (!qTokens.length || !tTokens.length) return 0;

    const qLen = qTokens.length;
    if (tTokens.length < qLen) return 0;

    let bestScore = 0;
    for (let i = 0; i <= tTokens.length - qLen; i++) {
      let exactCount = 0;
      let softCount = 0;
      for (let j = 0; j < qLen; j++) {
        const a = qTokens[j];
        const b = tTokens[i + j];
        if (a === b) {
          exactCount++;
          softCount++;
        } else if (softenSyllable(a) === softenSyllable(b) || levenshtein(a, b) <= 1) {
          softCount += 0.78;
        }
      }
      const exactRatio = exactCount / qLen;
      const softRatio = softCount / qLen;
      if (exactRatio === 1) return 0.98; // Full homophone match! (e.g. 阿濁斯 -> 阿啄思)
      if (qLen >= 2 && softRatio >= 0.75) {
        bestScore = Math.max(bestScore, softRatio * 0.9);
      }
    }
    return bestScore;
  }

  /**
   * Search a list of cards and return { exact: Card[], fuzzy: { card, reason, score }[] }
   */
  function searchCards(cards, rawQuery, options) {
    const q = (rawQuery || "").trim();
    if (!q) return { exact: cards, fuzzy: [] };

    const qLower = q.toLowerCase();
    const getMemoText = (options && options.getMemoText) || (() => "");
    const lemmaMatch = window.VocabIndex ? VocabIndex.lookupToken(qLower, null) : null;
    const lemmaBase = lemmaMatch ? lemmaMatch.baseWord : null;
    const isZhQuery = hasChinese(q);

    const exact = [];
    const fuzzy = [];

    for (const card of cards) {
      const wLower = card.word.toLowerCase();
      const memoText = getMemoText(card.id) || "";
      const zhCombined = `${card.zh} ${card.literalHint || ""} ${card.phraseType || ""} ${memoText}`;

      // 1. Exact substring or lemmatized match
      const isExact =
        wLower.includes(qLower) ||
        (lemmaBase && wLower === lemmaBase) ||
        zhCombined.toLowerCase().includes(qLower);

      if (isExact) {
        exact.push(card);
        continue;
      }

      // 2. Fuzzy fallback
      if (isZhQuery) {
        const memoScore = memoText ? chinesePhoneticScore(q, memoText) : 0;
        const zhScore = chinesePhoneticScore(q, `${card.zh} ${card.literalHint || ""}`);
        const bestZh = Math.max(memoScore, zhScore);
        if (bestZh >= 0.65) {
          fuzzy.push({
            card,
            score: bestZh,
            reason: memoScore >= zhScore ? "備忘錄同音／近音" : "中文同音／近音"
          });
        }
      } else if (qLower.length >= 3) {
        const enScore = englishFuzzyScore(qLower, card.word);
        const memoEnScore = memoText ? englishFuzzyScore(qLower, memoText) : 0;
        const bestEn = Math.max(enScore, memoEnScore);
        if (bestEn >= 0.55) {
          fuzzy.push({
            card,
            score: bestEn,
            reason: memoEnScore > enScore ? "備忘錄拼字相近" : "拼字相近"
          });
        }
      }
    }

    fuzzy.sort((a, b) => b.score - a.score);
    return { exact, fuzzy: fuzzy.slice(0, 25) };
  }

  return {
    searchCards,
    toPinyinTokens,
    englishFuzzyScore,
    chinesePhoneticScore
  };
})();
