import assert from "node:assert/strict";
import { buffer } from "node:stream/consumers";
import { it } from "node:test";
import archiver from "archiver";
import { extractTextFromFile } from "./resume-extract";
import { extractTextFromBuffer } from "./sage/extract";

// A synthetic Word file exercises the real ZIP writer and both DOCX import paths.
// No student files, storage credentials or AI provider are needed.
async function wordDocument(): Promise<Buffer> {
  const zip = archiver("zip");
  const output = buffer(zip);
  zip.append(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  </Types>`, { name: "[Content_Types].xml" });
  zip.append(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  </Relationships>`, { name: "_rels/.rels" });
  zip.append(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:p><w:r><w:t>Résumé</w:t></w:r></w:p>
      <w:p><w:r><w:t>Shipping &amp; receiving</w:t></w:r></w:p>
    </w:body>
  </w:document>`, { name: "word/document.xml" });
  await zip.finalize();
  return output;
}

it("reads a real DOCX through the resume uploader and Sage document extractor", async () => {
  const docx = await wordDocument();
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const expected = "Résumé\n\nShipping & receiving";
  assert.equal((await extractTextFromFile(docx, mime)).trim(), expected);
  assert.equal((await extractTextFromBuffer(docx, ".docx"))?.text, expected);
  assert.equal((await extractTextFromBuffer(docx, "DOCX", { maxChars: 6 }))?.text, "Résumé");
});
