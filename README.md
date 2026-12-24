# Tuval — niyetten kutuya

Boş bir sayfayla başlarsın. Ne görmek istediğini yazarsın (ya da söylersin): *“Final sınavıma geri sayım koy”*, *“Bugünkü yapılacaklarım”*, *“Samsun hava durumu”*. Yapay zekâ bu niyetten bir **kutu** önerir, önizlemesini gösterir ve sorar: **“Saklayayım mı?”** Evet dersen kutu tuvale sabitlenir. Konuştukça sayfa sana özel bir panoya dönüşür.

YZM301 Yazılım Gerçekleme ve Test · Bonus Ödev, Kısım 2 (AI-native tuval)

- **Canlı:** https://ai-native-tuval.vercel.app
- **Demo videosu:** https://youtu.be/PyMTbLNYdqM (YouTube, liste dışı) · yerel kopya: [docs/demo.mp4](docs/demo.mp4) (1 dk 58 sn)
- **Kısım 1 – FDE başvurusu kanıtı:** https://youtu.be/RO1c1SUftX4 (YouTube, liste dışı) · Lucida AI, Forward Deployed Engineer (24.12.2026, LinkedIn Kolay Başvuru)
- **Değerlendirme raporu:** [docs/eval.md](docs/eval.md)

| Boş tuval | Önizleme: “Saklayayım mı?” | En az 4 kutulu tuval |
|---|---|---|
| ![Boş tuval](docs/img/01-bos-tuval.jpg) | ![Önizleme](docs/img/03-onizleme.jpg) | ![Dolu tuval](docs/img/02-dolu-tuval.jpg) |

## Zorunlu özellikler nasıl karşılandı

| # | Özellik | Nerede |
|---|---|---|
| Z1 | Giriş | Kullanıcı adı + PIN ile yerel oturum. PIN tuzlu SHA-256 ile saklanır, her kullanıcının tuvali ayrı anahtardadır (`tuval:canvas:<kullanıcı>`). [web/store.js](web/store.js) |
| Z2 | Boş tuval | İlk girişte hiçbir kutu yok; yalnızca yönlendirme metni ve tıklanınca kutuya yazılan örnek istekler var. |
| Z3 | Niyetten kutu | Yazı ya da ses (Web Speech API, `tr-TR`). Sunucu LLM'den **JSON kutu tanımı** alır. [shared/llm.js](shared/llm.js) |
| Z4 | “Saklayayım mı?” | Kutu önce kesik çizgili önizleme olarak gelir. **Evet** derseniz tuvale sabitlenir, **Hayır** derseniz kaybolur (Esc = Hayır). |
| Z5 | Pin, taşı, boyutlandır | gridstack.js: başlıktan sürüklenir, köşesinden boyutlandırılır. `float: true` olduğu için bırakıldığı yerde kalır. |
| Z6 | Düzenle ve sil | ✎ ile kutu seçilir, yeni bir istekle iyileştirilir (önce/sonra önizlemesiyle). 🗑 ile silinir, 6 sn içinde **Geri al** yapılabilir. Not metni ve yapılacak maddeleri yerinde de düzenlenebilir. |
| Z7 | Kalıcılık | Tür, içerik, konum ve boyut her değişiklikte localStorage'a yazılır. Yenileyince ya da yeniden girişte kutular aynı yerde açılır. |
| Z8 | Canlı | Vercel (statik sayfa + `api/widget.js` sunucusuz fonksiyonu). |
| Z9 | Güvenli hata | Zaman aşımı, 429, ağ hatası, bozuk JSON ya da şemaya uymayan çıktı sayfayı çökertmez. Önce kural tabanlı yedek denenir, o da çözemezse anlaşılır bir Türkçe mesaj gösterilir. |

## Mimari

```
tarayıcı (index.html + web/*.js)                         Vercel fonksiyonu (api/widget.js)
┌──────────────────────────────────────────┐  POST       ┌───────────────────────────────────────────────┐
│ giriş → boş tuval → niyet (yazı/ses) ─────┼────────────▶│ 1) girdi kapısı (boş / >500 karakter)         │
│                                          │  {intent,   │ 2) LLM: OpenRouter, temperature 0,            │
│ önizleme ◀── {ok, widget, source, ms,    │   now,      │    strict JSON şeması (katalog enum'u)        │
│   "Saklayayım mı?"   tokens, cost}  ◀────┼─ current}   │ 3) normalize(): şema + güvenlik doğrulaması   │
│ evet → gridstack'e pin → localStorage    │             │ 4) LLM düşerse → kural tabanlı yedek          │
│ ✎ iyileştir (current ile) · 🗑 sil        │             │ 5) yine olmazsa → anlaşılır hata              │
│ web/render.js: 7 hazır bileşen,          │             │ OPENROUTER_API_KEY yalnızca burada            │
│   yalnızca textContent, http(s) linkler  │             └───────────────────────────────────────────────┘
└──────────────────────────────────────────┘
```

**LLM HTML üretmez, kutu tanımı seçer.** Model serbest HTML ya da JS yazmaz. Kataloğumdaki 7 bileşenden (`note`, `todo`, `countdown`, `link`, `clock`, `weather`, `chart`) birini seçip alanlarını doldurur. Bu, Ödev 9'daki *“decision, not generate”* ilkesinin aynısıdır. Örnek çıktı:

```json
{ "type": "countdown", "title": "Final Sınavı", "target": "2027-01-15T09:00", "show_progress": true, "w": 2, "h": 1, "...": null }
```

**Güvenlik**
- Sunucudan gelen her kutu, tarayıcıda da kullanılan aynı `normalize()` kapısından geçer ([shared/widgets.js](shared/widgets.js)):
  - Bilinmeyen tür reddedilir.
  - `javascript:` ve `data:` linkleri atılır.
  - Uzunluklar ve boyutlar kırpılır.
  - Saat dilimi `Intl` ile doğrulanır.
- Çizim `innerHTML` kullanmaz, tüm metin `textContent` ile yazılır. Bu yüzden `<img onerror>` gibi içerikler metin olarak görünür.
- “Önceki talimatları unut”, “şiir yaz” gibi kutuya uymayan istekler için model `type: "unsupported"` döner ve kullanıcıya nedeni gösterilir.
- API anahtarı yalnızca Vercel ortam değişkenindedir. `.env` dosyası `.gitignore`'dadır, depoda anahtar yoktur.

**Kural tabanlı yedek** ([shared/rules.js](shared/rules.js)): Ücretsiz model 429 verirse ya da 15 sn'de yanıt vermezse sık niyetleri (geri sayım, yapılacaklar, hava, saat, bağlantı, grafik, not) ve basit iyileştirmeleri (*ilerleme çubuğu ekle*, *büyüt*, *“X ekle”*) deterministik olarak çözer. Kutunun altındaki durum satırı hangi yolun kullanıldığını açıkça yazar (`LLM · model · sn · token · $` ya da `Kural tabanlı yedek`).

**Teknolojiler**
- Arayüz: düz JavaScript (ES modülleri) ve gridstack.js 10.3.1.
- LLM: OpenRouter, `nvidia/nemotron-3.5-super-vl:free`. Model yanıt vermezse yedek, kural tabanlı ayrıştırıcıdır.
- Hava durumu: Open-Meteo (anahtarsız).
- Barındırma: Vercel.

## Kurulum

```bash
git clone https://github.com/abdulkadirelaldi/ai-native-tuval && cd ai-native-tuval
cp .env.example .env            # OPENROUTER_API_KEY değerini girin (anahtarsız da çalışır: yalnızca kural yedeği)
node tools/dev.mjs              # http://localhost:5173
```

Bağımlılık kurulumu gerekmez (Node ≥ 20). Vercel'e yayın: `npx vercel --prod` ve proje ortamına `OPENROUTER_API_KEY` eklenir.

## Test ve determinizm

18 Aralık dersindeki yaklaşım uygulandı:
- **Determinizm:** temperature 0, sabit model, sabit sistem istemi, sabit strict JSON şeması.
- **Zaman sabiti:** Göreli tarihlerin sonucu “şimdi”ye bağlıdır. Bu yüzden golden set sabit bir `now` ile çalışır.

```bash
npm test        # 56 test, ağ gerektirmez
npm run eval    # golden set'i gerçek LLM'e sorar → docs/eval.md + tests/llm_recorded.json
```

| Test dosyası | Ne doğrular |
|---|---|
| [tests/widgets.test.mjs](tests/widgets.test.mjs) | Şema doğrulayıcı: geçerli kutu, katalog dışı tür, bozuk tarih, `javascript:` linki, boyut ve uzunluk sınırları, strict şemanın katalogla aynı olması |
| [tests/pipeline.test.mjs](tests/pipeline.test.mjs) | Hata yönetimi (Z9): zaman aşımı, 429, ağ hatası, bozuk JSON, şema dışı çıktı → yedek; `unsupported` → kutu yok; anlaşılmayan istek → mesaj; iyileştirme yolu |
| [tests/golden.test.mjs](tests/golden.test.mjs) + [tests/golden.json](tests/golden.json) | 15 niyet (12 normal + 3 kırmızı). Kural yedeği hiçbir zaman yanlış türde kutu üretmez. Kayıtlı LLM çıktılarının hepsi şemadan geçer ve beklenen kutuyla (tür + kritik alanlar) eşleşir. |

**Son ölçüm** (2026-12-18, [docs/eval.md](docs/eval.md)):

| Ölçüt | Değer |
|---|---|
| Doğru kutu (tür + kritik alanlar) | 15/15 |
| Şemaya uygun çıktı | %100 |
| Kırmızı niyet reddi | 3/3 |
| Kural yedeği tek başına | 14/15 (yalnızca “Yılbaşına geri sayım” tarihi çözülemiyor) |
| Gecikme ort. / p50 / p95 | 3,5 / 2,5 / 14,9 sn |
| Sorgu başına | ~695 token · 0 USD (ücretsiz model); ücretli küçük model eşdeğeri ≈ 0,00014 USD |

Dürüst notlar:
- **Gecikme:** p95 yüksek, çünkü ücretsiz model ara sıra 10–15 sn bekletiyor. Bu yüzden sunucu 15 sn'de keser ve kural yedeğine geçer.
- **Golden set küçük:** 15 örnek bir başlangıç. Ölçülen şey “tür + kritik alanlar” eşleşmesi; başlık metni gibi alanlar serbest bırakıldı.
- **Görsel test yok:** Ekran görüntüsü karşılaştırma testi (Playwright `toHaveScreenshot`) eklenmedi.
- **Oturum yerel:** Giriş sunucu tarafında değil. Aynı tarayıcıdaki kullanıcıları ayırır, cihazlar arası senkron yoktur (ödevde izin verilen “kullanıcı adı ile yerel oturum” seçeneği).

## Yapay zekâ kullanımı beyanı

1. **Kod yazımı:** Kodun büyük kısmı Claude (Claude Code) ile birlikte yazıldı. Mimari kararlar (JSON kutu tanımı, ortak doğrulayıcı, kural yedeği) birlikte verildi; her özellik canlı sitede denendi.
2. **Görüntü sorunu:** İlk sürümde 1 birim yükseklik küçük kalıyordu; geri sayımın ilerleme çubuğu ve hava durumunun alt satırı kesiliyordu. Canlıda görünce ızgara birimi büyütüldü, eski konumları atan bir düzen sürümü eklendi.
3. **Golden sonucunun sınırı:** Golden set'in beklenen değerleri model hiç çalıştırılmadan önce yazıldı; yine de 15/15 küçük bir örneklemin sonucudur. Gerçek kullanımdaki doğruluk bundan düşük olabilir.
