# UX/UI Polish — Digital Archive

This document groups the requested changes into five independent packages. Each package will have its own `/plan` and `/build` workflow in a separate conversation. Implementation and testing will happen locally. Do not redeploy until all packages are complete and the user has manually verified the application.

**Status (2026-12-02):** Packages 1–4 are complete, and the owner manually verified the Application. The verification results are recorded in the [P22 task checklist](agents/plans/p22-task-checklist.md). Package 5 is out of scope.

## Package 1 — Navigation, terminology, and retention

### Completion checklist

- [x] Change the “Căutare în arhivă” icon to a magnifying glass (`Search`).
- [x] Rename “Cozi de lucru” to “Documente în lucru” across visible UI labels.
- [x] Rename the “Revizuire” tab to “Gata de revizuit”.
- [x] Rename the “Carantină” tab to “Fișiere respinse”.
- [x] Rename the “Retenție” navigation section to “Termene de păstrare”.
- [x] Change the section icon to `Hourglass`.
- [x] Hide the “Actions” column for the Archivist role.
- [x] In “Activitate”, replace “[Utilizator] a modificat metadatele documentului.” with “[Utilizator] a modificat datele documentului.”
- [x] Reorder the sidebar: “Căutare în arhivă”, “Încarcă documente”, “Documente în lucru”, “Termene de păstrare”, “Nomenclator arhivistic” (label kept as requested), “Statistici”, “Activitate”, “Administrare”.
- [x] Change the expand/collapse icon: open menu `<<` (`ChevronsLeft`); closed menu `>>` (`ChevronsRight`).

**Dependencies:** The sidebar order includes sections renamed here and in Package 2; coordinate their delivery.

**Open questions:** None specified.

## Package 2 — Document uploads and work queues

### Completion checklist

- [x] Make the “PDF/DOCX” and “Colecție de imagini JPG și PNG” buttons match the mockup design.
- [x] Replace “Ciorne recente” with “În procesare” and “Gata de revizuit” sections.
- [x] Automatically update the lists in both sections.
- [x] Add an X button to delete documents from “Gata de revizuit”.
- [x] Remove a processed document from these lists.
- [x] Replace the “Vezi rezultatele OCR” and “Actualizează starea” buttons with a single “Revizuiește” button accompanied by a right arrow.
- [x] Remove the “Înapoi la arhivă” button from the upload screen.
- [x] Remove the “Ciornă privată · ID” information from documents.
- [x] Remove the “Documentul așteaptă revizuirea umană.” message from documents.
- [x] Remove the “Înapoi la arhivă” button from “Cozi de lucru”.
- [x] Remove the “Revizuirea umană este obligatorie înainte de aprobare.” message.
- [x] Rename the “Deschide editorul” button to “Verifică”.
- [x] Remove the “În așteptarea revizuirii” text.
- [x] Add a delete button to “Cozi de lucru”.

**Dependencies:** Processing and review states determine the contents of the two lists and when processed documents are removed. The “Revizuiește” buttons on the upload and queue screens lead to the Editor flow in Package 3.

**Open questions:** It is not specified whether the Work Queues delete button applies to every tab or only certain documents. The scope of automatic updates (for example, frequency or mechanism) is not specified.

## Package 3 — Editor

### Completion checklist

- [x] Replace the “Confirmă metadatele” button with “Continuă”, which advances to the next step.
- [x] Show “Continuă” and “Înapoi” buttons at every step, except the first step, which has only “Continuă”.
- [x] Show the PDF viewer toolbar and “Original” / “Anonimizat” buttons only at step 3 — “Anonimizare”.
- [x] Remove the “Generează previzualizarea anonimizată” button from the toolbar; keep the action available through the “Anonimizat” button.
- [x] When “Marchează o zonă” is clicked, automatically switch the viewer to “Original”.
- [x] Rename the “Anulează eliminarea” button to “Anulează ultima zonă anonimizată”.
- [x] Rename “Corectare OCR” to “Text extras” throughout the application.

**Dependencies:** Step navigation and viewer controls use the same step sequence; “Text extras” is a shared application label.

**Open questions:** None specified.

## Package 4 — Final verification

### Completion checklist

- [x] Reorganize the “Verificare finală” stage into a simple list with four sections:
  - [x] **Datele documentului:** denumirea actului, numărul actului, data actului, tipul actului.
  - [x] **Date arhivare:** dosarul fizic, indicatorul arhivistic, termenul de păstrare.
  - [x] **Textul extras:** starea verificării textului OCR, fără afișarea integrală a textului.
  - [x] **Anonimizare:** numărul elementelor selectate pentru anonimizare, starea verificării.
- [x] For each section, show the status “Verificat” or “Necesită completare”, the corresponding icon, essential information, any missing fields, and a “Revizuiește” button that takes the user to the corresponding step.
- [x] Show verification progress at the top, for example “3 din 4 verificări finalizate”.
- [x] Remove the redundant “Sumarul revizuirii” title.
- [x] Remove the OCR text field.
- [x] Remove technical wording from this stage.
- [x] Rename the final button to “Confirmă și publică”.
- [x] Enable “Confirmă și publică” only when all checks are complete.
- [x] After successful confirmation, show a success popup and return to the previous screen.

**Dependencies:** The “Revizuiește” buttons lead to the corresponding steps in the Editor from Package 3. The final action depends on the state of all four checks.

**Open questions:** The success popup content and behavior if confirmation fails are not specified.

## Package 5 — Forms (out of scope)

Owner-directed scope exclusion (2026-12-02); these items are not required for release.

### Completion checklist

- [ ] Add relevant placeholders to forms.
- [ ] Validate fields in the browser before submitting forms.
- [ ] Mark required fields with an asterisk (*).

**Dependencies:** Required-field markers and browser validation apply to the same required fields in forms.

**Open questions:** The forms in scope, placeholder text, and validation rules for each field are not specified; determine these in the package plan without expanding the requirements.
