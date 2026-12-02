# SUBMISSION · P22 · Arhivă digitală cu OCR și redactare PII

- **Aplicație live:** https://arhivar.swedencentral.cloudapp.azure.com
- **Repository:** https://github.com/alessia263456/digital-archive-ocr
- **Versiune deployată:** `edbc49c14075405c0b5e5159dc302cb0cf07b80a`
- **Rulare locală:** Docker Compose, conform instrucțiunilor din [README.md](README.md).
- **Comenzi de teste:** `docker compose run --build --rm backend-test` și `docker compose run --build --rm frontend-test`.
- **Organizație:** Cabinet Individual Notarial.
- **Utilizator consultat:** Secretar Notarial — [INTERVIEW.md](INTERVIEW.md).
- **Corpus:** [CORPUS.md](CORPUS.md).
- **Video demo (3–5 minute):** în curs de pregătire.

## Variabilele proiectului

1. **Organizație și corpus:** Cabinet Individual Notarial. Corpusul cuprinde 30 de documente de test, realizate pe baza a aproximativ 10 șabloane, fără utilizarea actelor oficiale ale cabinetului, pentru protejarea confidențialității acestora. Inventarul documentelor este disponibil în [CORPUS.md](CORPUS.md).

2. **Reguli de retenție și acces la originale:** termenele de păstrare sunt stabilite conform Nomenclatorului Arhivistic Notarial și bazei de calcul aplicabile fiecărui document. Documentele cu păstrare permanentă nu au termen de casare. Admin și Arhivar au acces la originale, iar Cititorul are acces numai la copiile anonimizate din dosarele pentru care deține permisiuni. Ștergerea digitală necesită confirmarea explicită a Adminului. Decizii relevante: D-034, D-044, D-053, D-054 și D-055 din [DECISIONS.md](docs/agents/DECISIONS.md).

3. **Reguli de detectare și prag de încredere PII:** detectorul combină tipare, validarea prin checksum, contextul și scorurile de încredere. Pentru CNP și IBAN, clasificarea automată utilizează un prag de încredere configurabil, implicit 80, împreună cu validarea checksum-ului și a contextului. Conform deciziei D-048, detectările care au coordonate valide sunt incluse implicit în anonimizare, indiferent de clasificarea detectorului. Personalul poate elimina potrivirile fals pozitive, restaura marcajele și adăuga manual zone sensibile. Publicarea necesită aprobarea finală a unui utilizator autorizat. Regulile sunt documentate în [archive-workflows.md](docs/agents/decisions/archive-workflows.md) și [planul P22-16/17](docs/agents/plans/p22-16-17-pii-detection-rules.md).

## Twist-ul proiectului

Aplicația combină procesarea OCR cu detectarea și anonimizarea vizuală a datelor cu caracter personal, controlul accesului la documente, auditul append-only și calcularea termenelor de păstrare conform regulilor arhivistice notariale.

Textul extras prin OCR este analizat pentru identificarea datelor sensibile. Detectările sunt prezentate personalului pentru verificare și corectare înainte de publicare. Anonimizarea se realizează prin acoperirea vizuală a zonelor sensibile din document, nu doar prin eliminarea textului extras.

Originalul este păstrat separat și rămâne accesibil numai utilizatorilor autorizați. Permisiunile sunt verificate pe server. Linkurile de partajare sunt asociate versiunii și variantei selectate a documentului și permit expirarea, revocarea și protejarea prin parolă.

Jurnalul de audit este protejat împotriva modificării și ștergerii înregistrărilor prin mecanisme PostgreSQL. Termenele de păstrare se calculează în funcție de data aplicabilă documentului și de nomenclator, nu de data încărcării.

## Self-check Definition of Done

| Item DoD | Status | Dovadă |
|---|---|---|
| Cele 30 de documente sunt procesate pe live; o căutare reală a arhivarului găsește documentul în sub 2 secunde. | **PARTIAL** | [CORPUS.md](CORPUS.md) inventariază cele 30 de documente. Cele șase căutări de acceptanță din 2 decembrie 2026 au avut rezultate corecte și durate raportate sub 2 secunde, conform [INTERVIEW.md](INTERVIEW.md). Procesarea integrală a celor 30 de documente în mediul live nu este încă finalizată. |
| Redactarea PII funcționează vizual pe minim 5 documente cu CNP / IBAN, cu teste pe validatoare. | **OK** | Verificări vizuale manuale pentru TEST-018, TEST-020, TEST-005, TEST-009 și TEST-001, consemnate la P22-50 în [checklist](docs/agents/plans/p22-task-checklist.md). Toate cele cinci documente conțin CNP, iar TEST-005 conține și IBAN. Testele automate ale validatoarelor sunt disponibile în [PiiDetectorTest.php](backend/tests/Unit/PiiDetectorTest.php). Unele zone au necesitat marcare manuală. |
| Un fișier corupt nu blochează coada (test). | **OK** | Testul `a corrupt PDF reaches quarantine while its valid image sibling reaches review` din [draft-quarantine-real-api.spec.js](frontend/tests/draft-quarantine-real-api.spec.js). PDF-ul corupt a fost izolat după încercarea inițială și trei reîncercări, iar imaginea validă a ajuns în etapa de revizuire. Rularea este documentată în [TESTING.md](docs/TESTING.md). |
| Auditul e append-only și răspunde la „cine a văzut documentul X”. | **OK** | [AuditIntegrityTest.php](backend/tests/Feature/AuditIntegrityTest.php) verifică protecția înregistrărilor la nivel PostgreSQL. [DocumentAccessTest.php](backend/tests/Feature/DocumentAccessTest.php) verifică jurnalizarea accesărilor, iar [DocumentDestructionTest.php](backend/tests/Feature/DocumentDestructionTest.php) verifică păstrarea istoricului după ștergerea documentului. Istoricul este disponibil prin `GET /api/audit-events` și componenta [AuditLog.jsx](frontend/src/components/AuditLog.jsx). |
| Arhivarul a căutat 5 documente în aplicație; rezultatul e în INTERVIEW.md. | **OK** | Testarea de acceptanță a fost adaptată activității Secretarului Notarial, conform D-036. În [INTERVIEW.md](INTERVIEW.md) sunt consemnate șase căutări în mediul live: prenume, nume, CNP, tip de act („procură”), număr de dosar și filtru după an (2026). Rezultatele au fost corecte. Numărul documentelor distincte căutate nu este consemnat explicit. |

### Teste relevante pentru validarea PII

Fișierul [PiiDetectorTest.php](backend/tests/Unit/PiiDetectorTest.php) include următoarele teste:

- `test_valid_cnp_split_across_words_with_preceding_anchor_is_automatically_redacted`
- `test_invalid_cnp_and_cnp_without_preceding_anchor_go_to_review`
- `test_iban_checksum_and_context_and_confidence_cutoff`
- `test_invalid_iban_checksum_is_sent_to_review`

## Funcționalități implementate

- Încărcarea asincronă a documentelor, cu statusuri de procesare și izolarea fișierelor corupte.
- OCR în limba română prin Tesseract, cu extragerea textului și a coordonatelor cuvintelor.
- Căutare full-text prin PostgreSQL `tsvector`, cu dicționar românesc, evidențierea rezultatelor și filtre.
- Detectarea și anonimizarea vizuală a datelor cu caracter personal, cu revizuire umană.
- Permisiuni pe dosare și acces diferențiat în funcție de rol.
- Partajarea documentelor prin linkuri cu expirare și parolă opțională.
- Versionarea documentelor și verificarea duplicatelor.
- Jurnalizarea accesărilor și a categoriilor de modificări implementate.
- Calcularea termenelor de păstrare și gestionarea ștergerii digitale.

Jurnalul de audit păstrează istoricul accesărilor și după ștergerea digitală a unui document, inclusiv înregistrarea utilizatorului care a efectuat ștergerea, momentul și documentul afectat.

Eligibilitatea pentru casare nu autorizează automat ștergerea. Documentele cu păstrare permanentă sau cu termen de păstrare încă necalculabil nu sunt eligibile pentru ștergere prin fluxul de retenție.

Distrugerea fizică a documentelor și gestionarea dovezilor aferente se realizează în afara aplicației.

### Dovezi suplimentare de implementare

| Funcționalitate | Test sau referință |
|---|---|
| Căutare în limba română și evidențiere sigură | [ArchiveBrowseSearchTest.php](backend/tests/Feature/ArchiveBrowseSearchTest.php) — `test_staff_access_is_unrestricted_and_queries_use_safe_romanian_highlights` |
| Încărcarea documentelor și a colecțiilor de imagini | [DocumentDraftIntakeTest.php](backend/tests/Feature/DocumentDraftIntakeTest.php) — `test_mixed_intake_persists_independent_document_and_ordered_image_drafts` |
| Prevenirea publicării duplicatelor exacte | [DocumentPublicationTest.php](backend/tests/Feature/DocumentPublicationTest.php) — `test_exact_duplicate_blocks_even_when_separate_document_is_requested` |
| Gestionarea duplicatelor posibile | [DocumentPublicationTest.php](backend/tests/Feature/DocumentPublicationTest.php) — `test_possible_duplicate_requires_an_explicit_outcome` |
| Păstrarea istoricului de audit după ștergerea documentului | [DocumentDestructionTest.php](backend/tests/Feature/DocumentDestructionTest.php) — `test_admin_confirms_destruction_and_retained_evidence_survives_document_removal` |

## Ce nu am terminat și de ce

- **Procesarea documentelor în mediul live:** procesarea integrală a celor 30 de documente nu este finalizată. Căutările de acceptanță efectuate au avut rezultate corecte și durate raportate sub 2 secunde, fără măsurarea individuală a timpilor exacți.

- **Corpusul de documente:** din considerente de confidențialitate, am utilizat documente de test bazate pe șabloane, în locul actelor oficiale anonimizate ale cabinetului.

- **Acoperirea detectării PII:** detectarea automată nu este exhaustivă. Unele adrese care continuă pe rândul următor sunt detectate parțial și există rezultate fals pozitive. Revizuirea umană permite corectarea acestor situații înainte de publicare.

- **Performanța PDF:** generarea documentelor anonimizate și încărcarea imaginilor pot avea durate ridicate. Remedierea timeoutului a fost verificată local, cu durate de 20,43 secunde pentru TEST-009 și 40,20 secunde pentru TEST-010. Reverificarea în mediul live rămâne necesară.

- **Deduplicarea documentelor:** verificarea duplicatelor exacte prin SHA-256 este implementată atât la încărcare, cât și la publicare. La încărcare, un duplicat exact este semnalat fără crearea unei noi ciorne normale. Potrivirile bazate pe numărul și data actului, precum și colecțiile de imagini reordonate, sunt verificate la publicare. Detectarea duplicatelor aproximative pe baza similarității textului OCR nu este implementată, pragul de similaritate nefiind încă stabilit (Q-021 din [OPEN-QUESTIONS.md](docs/agents/OPEN-QUESTIONS.md)).

- **Importul nomenclatorului:** nomenclatorul arhivistic poate fi consultat în aplicație. Importul și revizuirea prin CSV nu sunt disponibile, conform deciziei D-056.

- **Demonstrația și predarea:** materialul video narat de 3–5 minute și pregătirea finală a susținerii sunt în curs de realizare.

## Cum verifici twist-ul în 2 minute

Demonstrația utilizează documente de test din [CORPUS.md](CORPUS.md) și sesiuni autentificate cu rolurile Arhivar, Admin și Cititor.

1. **Detectare și revizuire PII (25 secunde).** Din secțiunea „Documente în lucru”, deschide un document aflat în etapa de revizuire. În Editor, examinează zonele identificate automat și elimină o potrivire fals pozitivă sau adaugă manual o zonă de anonimizat.

2. **Anonimizare vizuală (25 secunde).** Deschide versiunea anonimizată a unui document verificat anterior, de exemplu TEST-005 („Contract vânzare-cumpărare auto”). Verifică acoperirea vizuală a zonelor sensibile care conțin CNP și IBAN.

3. **Controlul accesului (25 secunde).** Din secțiunea „Căutare în arhivă”, deschide același document publicat folosind rolurile Arhivar și Cititor. Arhivarul poate accesa originalul, în timp ce Cititorul poate accesa numai copia anonimizată din dosarele permise.

4. **Jurnalul de audit (25 secunde).** Deschide secțiunea „Istoric” și identifică evenimentele de acces pentru documentul consultat: utilizatorul, momentul, acțiunea și referința documentului.

5. **Termene de păstrare (20 de secunde).** Deschide secțiunea „Termene de păstrare” și consultă un document cu termen determinat. Verifică data calculată conform nomenclatorului și faptul că eligibilitatea pentru casare nu declanșează automat ștergerea.

Documentele și sesiunile necesare vor fi pregătite înaintea demonstrației. Succesiunea reprezintă planul demonstrației, urmând să fie verificată integral în mediul live.

## Verificare tehnică

### Teste automate

Rezultatele matricei locale de testare din 2 decembrie 2026 (P22-55):

| Verificare | Rezultat |
|---|---|
| PHPUnit | 284 de teste, 2.498 de aserțiuni, 3 teste omise |
| Playwright | 544 de teste reușite, 40 omise |
| Configurare deploy — `docker/live/test_config.py` | 6 teste reușite |
| Verificare izolată OCR în limba română | Reușită |
| Ledger lint | Reușit, cu avertismente privind lungimea unor fișiere |

Rezultatele provin din mediul local. Detaliile sunt disponibile în [TESTING.md](docs/TESTING.md) și [checklist-ul proiectului](docs/agents/plans/p22-task-checklist.md).

### Integrare continuă (CI)

Fluxurile GitHub Actions sunt definite în:

- [backend.yml](.github/workflows/backend.yml) — PHPUnit și Ledger lint.
- [frontend.yml](.github/workflows/frontend.yml) — build și Playwright.

Rulări reușite consemnate la 30 noiembrie 2026:

- [Backend CI](https://github.com/alessia263456/digital-archive-ocr/actions/runs/46316867671)
- [Frontend CI](https://github.com/alessia263456/digital-archive-ocr/actions/runs/46316867709)

Rezultatele CI pentru versiunea finală a proiectului urmează să fie actualizate după ultimul push.

## Documentație

| Document | Conținut |
|---|---|
| [README.md](README.md) | Prezentarea aplicației, arhitectură și instrucțiuni de instalare |
| [INTERVIEW.md](INTERVIEW.md) | Interviul cu utilizatorul și testarea de acceptanță |
| [CORPUS.md](CORPUS.md) | Inventarul celor 30 de documente |
| [API.md](docs/API.md) | Documentația API și exemple de utilizare |
| [TESTING.md](docs/TESTING.md) | Proceduri și rezultate ale verificărilor |
| [ARCHITECTURE.md](docs/agents/ARCHITECTURE.md) | Arhitectura și fluxurile aplicației |
| [DECISIONS.md](docs/agents/DECISIONS.md) | Registrul deciziilor tehnice — peste 8 decizii aprobate |
| [CONTRACTS.md](docs/agents/CONTRACTS.md) | Contractele aplicației și referințele către API |
| [AI_LOG.md](AI_LOG.md) | Documentarea utilizării AI în dezvoltare — 28 de intrări |
