# Modificări UX/UI – Arhivă digitală

## 1. Căutare în arhivă

- [ ] Schimbarea iconiței în lupă (`Search`).

## 2. Încărcare documente

- [ ] Butoanele „PDF/DOCX” și „Colecție de imagini JPG și PNG”
  să respecte designul din mockup.
- [ ] Înlocuirea secțiunii „Ciorne recente” cu două secțiuni:
  - „În procesare”
  - „Gata de revizuit”
- [ ] Listele din cele două secțiuni să se actualizeze automat.
- [ ] Adăugarea unui buton X pentru ștergerea documentelor
  din secțiunea gata de revizuit.
- [ ] Un document procesat să nu mai apară în aceste liste.
- [ ] Înlocuirea butoanelor „Vezi rezultatele OCR” și
  „Actualizează starea” cu un singur buton „Verifică”,
  însoțit de o săgeată spre dreapta.
- [ ] Eliminarea butonului „Înapoi la arhivă”.
- [ ] Eliminarea următoarelor informații afișate la documente:
  - „Ciornă privată · ID”
  - Ora finalizării OCR
  - „Documentul așteaptă revizuirea umană.”

## 3. Cozi de lucru

- [ ] Redenumirea secțiunii „Cozi de lucru” în
  „Documente în lucru”.
- [ ] Eliminarea butonului „Înapoi la arhivă”.
- [ ] Redenumirea tabului „Revizuire” în „De revizuit”.
- [ ] Redenumirea tabului „Carantină” în „Fișiere respinse”.
- [ ] Eliminarea mesajului „Revizuirea umană este obligatorie
  înainte de aprobare.”
- [ ] Redenumirea butonului „Deschide editorul” în „Verifică”.
- [ ] Eliminarea textului „În așteptarea revizuirii”.
- [ ] Buton pentru ștergere.

## 4. Editor

### 4.1. Vizualizator PDF și anonimizare

- [ ] Toolbarul vizualizatorului PDF și butoanele
  „Original” / „Anonimizat” să apară doar la pasul 3 –
  Anonimizare.
- [ ] Eliminarea butonului „Generează previzualizarea
  anonimizată” din toolbar.
  - Acțiunea rămâne disponibilă prin butonul „Anonimizat”.
- [ ] La apăsarea butonului „Marchează o zonă”,
  vizualizatorul să treacă automat la „Original”.
- [ ] Redenumirea butonului „Anulează eliminarea” în
  „Anulează ultima zonă anonimizată”.

### 4.2. Navigarea între pași

- [ ] Înlocuirea butonului „Confirmă metadatele” cu
  „Continuă”, care duce la pasul următor.
- [ ] La fiecare pas să existe butoanele „Continuă”
  și „Înapoi”, cu excepția primului pas, care are
  doar „Continuă”.
- [ ] Redenumirea „Corectare OCR” în „Text extras”
  peste tot în aplicație.

### 4.3. Verificare finală

- [ ] Reorganizarea etapei „Verificare finală” într-o
  listă simplă cu patru secțiuni:

  1. **Datele documentului**
     - Denumirea actului
     - Numărul actului
     - Data actului
     - Tipul actului

  2. **Date arhivare**
     - Dosarul fizic
     - Indicatorul arhivistic
     - Termenul de păstrare

  3. **Textul extras**
     - Starea verificării textului OCR
     - Fără afișarea integrală a textului

  4. **Anonimizare**
     - Numărul elementelor selectate pentru anonimizare
     - Starea verificării

- [ ] Pentru fiecare secțiune, afișarea următoarelor:
  - Starea: „Verificat” sau „Necesită completare”.
  - Iconița corespunzătoare stării.
  - Informațiile esențiale.
  - Eventualele câmpuri lipsă.
  - Un buton „Revizuiește”, care trimite utilizatorul
    la pasul corespunzător.

- [ ] Afișarea progresului verificării în partea de sus,
  de exemplu „3 din 4 verificări finalizate”.
- [ ] Eliminarea titlului redundant „Sumarul revizuirii”.
- [ ] Eliminarea câmpului cu textul OCR.
- [ ] Eliminarea formulărilor tehnice din această etapă.
- [ ] Redenumirea butonului final în „Confirmă verificarea”.
- [ ] Activarea butonului „Confirmă verificarea” numai
  când toate verificările sunt finalizate.
- [ ] După confirmarea cu succes a verificării:
  - Afișarea unui popup de succes.
  - Revenirea la ecranul anterior.

## 5. Activitate

- [ ] Înlocuirea formulării:
  - Actuală: „[Utilizator] a modificat metadatele documentului.”
  - Nouă: „[Utilizator] a modificat datele documentului.”

## 6. Retenție

- [ ] Redenumirea secțiunii „Retenție” în
  „Termene de păstrare”.
- [ ] Schimbarea iconiței în `Hourglass`.
- [ ] Eliminarea coloanei „Acțiuni” pentru rolul Arhivar.

## 7. Meniu lateral

### 7.1. Ordinea elementelor

- [ ] Reordonarea elementelor din meniu astfel:

  1. Căutare în arhivă
  2. Încarcă documente
  3. Documente în lucru
  4. Termene de păstrare
  5. Nomenclator
  6. Statistici
  7. Activitate
  8. Administrare

### 7.2. Extinderea și restrângerea meniului

- [ ] Modificarea iconiței butonului de extindere/restrângere:
  - Meniu deschis: `<<` (`ChevronsLeft`)
  - Meniu închis: `>>` (`ChevronsRight`)

## 8. Formulare

- [ ] Adăugarea de placeholder-uri relevante în formulare.
- [ ] Validarea câmpurilor în browser înainte de trimiterea
  formularelor.
- [ ] Marcare cu * când câmpurile sunt obligatorii în formulare.