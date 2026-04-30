# WebNote — Highlight & Notes (Chrome Extension)

Web sayfalarında metin seçip vurgulamana ve not eklemene izin veren hafif bir tarayıcı uzantısı. Her şey cihazında kalır — **AI yok, hesap yok, sunucu yok**.

## Özellikler

### Sayfada
- Metin seçince çıkan kayan, kompakt **araç çubuğu** (5 renk + Not + Kopyala)
- Klavye kısayolları: `1`-`5` renkler, `N` not ekle, `C` kopyala, `Esc` kapat
- Vurguya tıkla → not panelini aç (otomatik kaydet, karakter sayacı, `Ctrl+Enter` kaydet, `Esc` kapat)
- **Dark mode** otomatik (sistem temasına göre)
- Toast bildirimleri ("Vurgulandı", "Kopyalandı"…)
- Sağ tık → "WebNote: Seçimi vurgula"

### Popup (uzantı simgesi)
- **Arama** (Ctrl+F): vurgu/not içinde anlık arama, eşleşmeyi vurgulu gösterir
- **Renge göre filtre**: tıklayarak yalnızca o rengi göster
- **Satıriçi not düzenleme**: not alanına tıkla → düzenle → blur'da otomatik kayıt
- Her vurgu: rengi anında değiştir, kopyala, sil, sayfada konuma git
- Karanlık mod desteği

### Dışa Aktarma
- 📄 **PDF** (yeni sekmede yazdırılabilir görünüm → "PDF olarak kaydet")
- 📝 **Markdown** (.md), 🌐 **HTML** (.html), `{ }` **JSON**, 📋 **TXT**
- 📎 **Panoya kopyala**
- 📦 **Tüm sayfaları yedekle** (tek JSON)
- Dosya adı: `webnote-<sayfa-slug>-<tarih>.<uzantı>`
- Filtre/arama aktifse yalnızca **görünen** vurgular dışa aktarılır

### Kalıcılık
- Yenilemede **kaybolmaz**: `chrome.storage.local`'da, URL bazlı saklanır
- Restore: önceki/sonraki 32 karakter bağlamla metni yeniden bulur (3 kademeli fallback)

## Yükleme (Geliştirici Modu)

1. `chrome://extensions` → **Developer mode**
2. **Load unpacked** → bu klasörü seç
3. Bir web sayfası aç, metin seç → araç çubuğu görünür

## Chrome Web Store Yayını

1. Klasörü zip'le.
2. [Chrome Developer Dashboard](https://chrome.google.com/webstore/devconsole)'a yükle.
3. Tek seferlik 5 USD geliştirici kayıt ücreti.
4. Her güncellemede `manifest.json`'daki `version`'ı artır.

## Klavye Kısayolları

Toolbar (metin seçildikten sonra): `1`-`5` renkler · `N` not · `C` kopyala · `Esc` kapat
Not paneli: `Ctrl+Enter` veya `Esc` kaydet+kapat
Popup: `Ctrl+F` aramaya odaklan · `Esc` menüleri kapat

## Bilinen Sınırlar

- 5000 karakterden uzun seçimler atlanır
- Yalnızca üst frame'de çalışır
- `chrome://`, `edge://`, web mağazası, PDF görüntüleyici sayfalarında çalışmaz
- PDF export tarayıcının yazdırma diyalogunu kullanır → "Hedef: PDF olarak kaydet"
