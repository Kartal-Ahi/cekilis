# ⚙️ Kurulum ve Yönetim (Çekilişi yapan kişi için)

Katılımcılar QR kodu okutup ya da linke girip isimlerini yazar; yönetici kendi bilgisayarından çekilişi başlatır. Kazanan sayısı seçilebilir, aynı kişi iki kez kazanamaz. 300+ katılımcıyla test edildi.

## Kurulum ve çalıştırma

Gerekli: [Node.js](https://nodejs.org) (18 veya üstü)

**Windows:** `BASLAT.bat` dosyasına çift tıklayın.

**Diğer:**
```bash
npm install
node server.js
```

Yönetim paneli tarayıcıda otomatik açılır. Panelin linki her başlatmada değişen gizli bir anahtar içerir, kimseyle paylaşmayın.

## Özellikler

- Yönetim panelinde büyük QR kod ve katılım linki
- Canlı katılımcı listesi, arama ve uygunsuz isimleri silme
- Kazanan sayısını seçip çekiliş; dönen isim animasyonu, kazananlar tek tek açıklanır
- Aynı kişi iki kez kazanamaz (birden fazla tur yapılabilir)
- Aynı isim ve aynı cihazdan ikinci kayıt engellenir
- Kayıtları açma/kapama, sunum modu, kazananları kopyalama
- Katılımcılar sonucu kendi telefonlarında görür
- Seçim `crypto.randomInt` ile adil şekilde sunucuda yapılır
- Veriler `data.json` dosyasına kaydedilir, sunucu kapansa da kaybolmaz

## Bağlantı

- Katılımcılar bilgisayarla **aynı Wi-Fi** ağında olmalı. İlk çalıştırmada Windows Güvenlik Duvarı izni verilmeli.
- İnternetten erişim için bir tünel (ör. `cloudflared tunnel --url http://localhost:8080`) kullanıp çıkan adresi paneldeki **Bağlantı ayarları** kısmına yazın; QR o adrese döner.

## Ayarlar (ortam değişkenleri)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8080` | Sunucu portu |
| `ADMIN_KEY` | rastgele | Yönetim paneli anahtarı |
| `NO_OPEN` | — | Ayarlanırsa tarayıcı otomatik açılmaz |
