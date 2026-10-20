# Evidencija isporučenih porudžbina

U admin panelu otvori **Prodaja / Excel** (`/sales`). Ova verzija priprema podatke za ručni prenos u Excel Online. Ne povezuje se sa Microsoft nalogom i ne upisuje direktno u SharePoint.

Stranica ima četiri kartice: **Priprema**, **Prenos u Excel**, **Pregled prodaje** i **Uputstvo**. Porudžbine su prikazane po 5, 10 ili 20 na strani, a detalje otvaraš klikom na porudžbinu. Izbor, povezivanje proizvoda i izmene datuma ostaju sačuvani pri prelasku na drugu stranu ili karticu. Nabavne cene menjaš u Excel kartici **Proizvodi**, pa učitavaš najnoviji fajl u aplikaciju. Ponovno učitavanje cele stranice briše nesnimljene izmene; dugme **Pripremi za Excel** čuva pripremu u bazi.

**Izaberi spremne na strani** dodaje samo porudžbine sa trenutno prikazane strane. Možeš nastaviti na drugim stranama do ukupno 100 izabranih porudžbina. Posle pripreme automatski se otvara kartica za prenos. Dodatne opcije za preuzimanje i dopunu fajla nalaze se pod **Druge opcije prenosa i ispravka pripreme**.

## Prvi put

1. U OneDrive/SharePoint sačuvaj `artifacts/Promaja_evidencija-pripremljena.xlsx` kao svoju glavnu evidenciju. To je popravljena kopija poslatog primera, bez dodatih porudžbina. Ako si u međuvremenu uneo prodaje u online verziju, prvo preuzmi tu najnoviju verziju i koristi **Dopuni postojeći Excel**, da sačuvaš te unose.
2. U aplikaciji klikni **Učitaj cene iz Excela** i izaberi najnoviji preuzeti fajl kad promeniš proizvode ili nabavne cene. Početni katalog već sadrži 78 proizvoda iz poslatog primera.
3. Proveri nabavne cene koje su prazne ili upisane kao 0. Nabavna cena treba da obuhvati gotov proizvod i pripadajući materijal/ambalažu, bez ponovnog dodavanja istih troškova.

## Svakodnevni unos

1. U **Narudžbine** proveri Bex statuse za nove isporuke. Prodaja koristi poslednji sačuvan Bex status. Automatsko osvežavanje postojećeg ekrana Narudžbine proverava vidljive porudžbine, pa po potrebi prođi kroz stranice.
2. U **Prodaja / Excel** izaberi isporučene porudžbine. Pregled prodaje obuhvata sve stranice narudžbina. Ako naziv iz prodavnice nije prepoznat, poveži ga sa proizvodom iz Excel kataloga; povezivanje se pamti. Ako datum isporuke nedostaje, unesi ga sa Bex podataka.
3. Proveri nabavne cene i klikni **Pripremi za Excel**. Prodajna cena i količina uzimaju se iz same porudžbine, a nabavna iz cenovnika. Priprema čuva originalne podatke radi evidencije; prikaz profita i Excel obračun koriste poslednju nabavnu cenu.
4. U koraku 2 izaberi pripremljene porudžbine i klikni **Kopiraj za Excel Online**. U kartici **Prodaja** izaberi ćeliju u koloni A prvog praznog reda i nalepi Ctrl+V. Za prvi unos to je A8. Prenosi se osam kolona A:H: datum, proizvod, količina, formula za nabavnu cenu iz **ProizvodiTabela**, stvarna prodajna cena, formule za prihod/profit i ID stavke. H7 treba da se zove **ID stavke**.
5. Proveri rezultat i sačekaj da Excel sačuva izmene. Zatim u aplikaciji klikni **Potvrdi da je upisano u Excel**. Tek tada porudžbina ulazi u potvrđenu istoriju i obračun u aplikaciji.

## Jednokratni proizvodi van cenovnika

Ako proizvod ne postoji u kartici Proizvodi i nećeš ga redovno prodavati, u detaljima porudžbine pod **Proizvod u Excelu** izaberi **Jednokratni proizvod — ručni unos**. Naziv i stvarna prodajna cena dolaze iz porudžbine. Izaberi **Nabavna / kom.** ili **Zarada / kom.** i unesi iznos u RSD po komadu. Na primer, za prodajnu cenu 320 RSD i zaradu 20 RSD nabavna je 300 RSD. Za dva komada profit je 40 RSD.

Takav proizvod možeš pripremiti i kopirati zajedno sa redovnom robom, bez dodavanja u stalni katalog. Ručna nabavna cena čuva se za tu prodaju i ostaje ista pri kasnijem učitavanju ili povezivanju cenovnika. Ne ostavljaj cenu praznom i ne upisuj 0 umesto nepoznatog troška.

Za ispravan **Excel mesečni zbir**, jednom osveži najnoviju preuzetu evidenciju opcijom **Poveži cene u postojećem Excelu** i sačuvaj preuzet fajl kao glavnu online evidenciju. Originalni mesečni šablon sabirao je samo proizvode iz kataloga. Osveženi šablon sabira sve prodaje, uključujući jednokratne, i posebno prikazuje njihov zbir u redu **Od toga jednokratne prodaje**. Dnevni i mesečni pregled u aplikaciji uključuju ih odmah posle potvrde upisa.

U Excelu je ručna nabavna cena jednokratne stavke broj, a cena redovne robe formula. Nemoj menjati ID stavke: oznaka `:once` čuva razliku između ovih stavki pri kasnijem popravljanju fajla i proveri duplikata.

Ponovni klik na pripremu ne pravi novu evidenciju iste porudžbine. Ručno lepljenje u Excel ipak može napraviti duplikat: istu pripremu nalepi samo jednom. Ako si je već uneo, samo potvrdi upis. Ako si pogrešio prilikom pripreme, a još nisi uneo redove, poništi pripremu i uradi je ponovo.

## Dopuna fajla sa proverom duplikata

Ako si prodaje već nalepio sa starim fiksnim nabavnim cenama, ne dodaj ih ponovo. U **Prenos u Excel → Druge opcije prenosa i ispravka pripreme → Poveži cene u postojećem Excelu** izaberi najnoviji .xlsx preuzet iz online evidencije. Ova opcija ne dodaje prodaje: povezuje kolonu D postojećih redova sa karticom Proizvodi i preračunava profit. Sačuvaj dopunjen fajl kao svoju glavnu online evidenciju. Istovremeno se cenovnik iz tog fajla učitava u admin panel.

Umesto kopiranja možeš izabrati **Dopuni postojeći Excel**. Izaberi najnoviji .xlsx koji si upravo preuzeo iz online evidencije. Aplikacija dodaje izabrane pripremljene stavke u taj fajl i preuzima dopunjenu kopiju. Sačuvaj je na OneDrive/SharePoint kao glavnu evidenciju, sačekaj snimanje, pa potvrdi upis u aplikaciji.

Provera ID-a u koloni H sprečava ponovno dodavanje iste stavke u dopunjavanju fajla. Stariji ručni unosi bez ID-a ne mogu pouzdano da se povežu sa porudžbinama: uporedi ih i potvrdi postojeći unos bez novog lepljenja. Koristi najnoviju verziju i izbegni zamenu fajla dok neko drugi unosi izmene.

**Preuzmi stavke .xlsx** daje zaseban pregled samo izabranih porudžbina. Taj fajl nije zamena za glavnu evidenciju. Za kopiranje u postojeći fajl koristi dugme za kopiranje u aplikaciji, jer ono priprema formule koje rade u bilo kom odredišnom redu.

## Obračun

- Datum prodaje je datum isporuke kupcu, ne datum kreiranja porudžbine ili Bex isplate. Ako Bex nema datum isporuke, aplikacija traži ručni unos i ne izmišlja datum.
- Prihod = količina × cena robe iz porudžbine. Profit od robe = prihod − količina × nabavna cena. Dostava, porezi i drugi troškovi poslovanja nisu uračunati u taj profit.
- Nabavna cena redovne robe u Prodaja traži se po nazivu proizvoda u **ProizvodiTabela**. Promena nabavne cene menja i profit ranijih prodaja tog proizvoda. Jednokratne stavke zadržavaju ručnu nabavnu cenu. Prodajna cena ostaje stvarna cena iz porudžbine, da izmena cenovnika ne promeni ostvareni prihod ili popust.
- Grbava Žuta, Neutral, Plava, Pink i Red Head imaju nabavnu cenu 1.500 RSD; pri prodajnoj 1.500 RSD profit je 0. Originalne nule za ovih pet proizvoda ispravljaju se pri učitavanju starog kataloga. Kasnije nenulte nabavne cene se poštuju.
- Excel promene se obračunavaju unutar istog fajla. Admin panel nema pristup online izmenama: nakon promene Proizvodi preuzmi najnoviji fajl i klikni **Učitaj cene iz Excela**. Tada se ažuriraju prikaz profita pripremljenih i potvrđenih prodaja i pregledi u aplikaciji; stvarne prodajne cene i količine ostaju iste.
- Ako nabavna cena nedostaje, formula ostavlja nabavnu cenu/profit praznim, umesto da izmisli cenu 0. U aplikaciji se nepotpun profit označava kao nedostajući.
- Primer sa slika: 14.10.2026, PF Vobler Žuti, 1 komad, nabavna 580 RSD, prodajna 1.290 RSD, prihod 1.290 RSD, profit od robe 710 RSD. Otkup 1.770 RSD sadrži i 480 RSD dostave.
- Status 5 znači isporuku, a potvrda isplate otkupnine vodi se odvojeno. Za evidenciju prodaje nije obavezno čekati isplatu.
- U Excelu izaberi prvi dan željenog meseca u **Mesečni pregled!B4**. Dodata kartica **Dnevni pregled (uvoz)** automatski prikazuje dane istog meseca, komade, prihod i profit, uključujući i ostale ručne prodaje u Excelu.
- Pregled u aplikaciji obuhvata samo porudžbine čiji je upis potvrđen kroz ovaj sistem. Ne čita ostale ručne prodaje iz online fajla.
- Popravljena kopija i dopuna fajla zamenjuju stare fiksne opsege strukturisanim referencama, tako da mesečni obračuni i zalihe uključuju i prodaje posle reda 2007.

## Provera za održavanje

`npm run test:sales` proverava obračune, datume, neisporučene/vraćene porudžbine, nedostajuće cene, formule, duplikate i proširenje preko 2.000 redova. `npm run build` proverava kompletan Next.js projekat.

Popravljenu kopiju bez novih prodaja možeš ponovo napraviti komandom:

```powershell
node scripts/prepare-sales-workbook.mjs "putanja-do-najnovijeg-fajla.xlsx"
```

Nova evidencija koristi MongoDB kolekcije `sales_ledger`, `sales_settings` i `sales_product_mappings`. ID porudžbine je jedinstveni ključ evidencije prodaje. Nijedan kupčev kontakt se ne izvozi u Excel. Nove API rute proveravaju admin pristup.

Automatski direktan upis ostaje za posebno povezivanje Microsoft naloga, izabranog fajla i dozvola. Microsoft Graph Excel pristup zahteva prijavljenog korisnika i dozvole za pisanje: https://learn.microsoft.com/en-us/graph/api/workbook-createsession?view=graph-rest-1.0.
