import { describe, expect, it } from "vitest";
import { qrMatrix, qrPath, QR_MAX_BYTES } from "../../src/components/portal/device/qr";

// Vectors from a reference encoder (python-qrcode 8, byte mode, level M, the mask forced), as hex rows without the quiet zone.
const VECTORS: readonly { text: string; mask: number; version: number; rows: readonly string[] }[] = [
  { text: "HELLO", mask: 0, version: 1, rows: ["1fce7f", "105641", "17445d", "17465d", "17555d", "104d41", "1fd57f", "b00", "154a12", "150c42", "cd1f", "15ac42", "ced54", "16a6", "1fc2e7", "1047b0", "1756e7", "174866", "175515", "104c52", "1fd567"] },
  { text: "https://torah.example.test/device#ABCDE23456", mask: 5, version: 4, rows: ["1fcf0557f", "1050d9d41", "1753bd15d", "17510035d", "17452c15d", "1043d9d41", "1fd55557f", "1804200", "1059e85ce", "b3d6261c", "8e924894", "1b9c515be", "de5fdef1", "158c517e7", "14e02cea", "18a4660bd", "c47ca5b5", "e887fecd", "104f233ed", "19997cb5f", "dc7d1c28", "1ebfd5fb4", "105bb199e", "1302c000c", "1a7cb23fc", "1463315", "1fcce5b56", "10400031f", "1746e69f9", "1746916b5", "174595cbb", "104a7363c", "1fd89a5e6"] },
  { text: "https://crc.example.test/device#XYZ789MNPQ-extra-path-for-version-5", mask: 0, version: 5, rows: ["1fc61cda7f", "105c687f41", "174832005d", "174c2d645d", "175c80f25d", "104c8a6741", "1fd555557f", "c1e3a00", "1544960912", "33eb6884d", "747c0577", "d979ab862", "12cfeca9cb", "11a3379941", "f675841e7", "122e20ce90", "1f76415acb", "283ebc5c1", "5414b1057", "62fedd9e2", "1d7d4faac8", "eb4fc59eb", "1956548c27", "41a1f3b90", "ed834196a", "cb4b69dcb", "1258348173", "dacda9d51", "16c7bdbdf1", "16f59b1b", "1fcbc85f59", "1043f0fd18", "175aa159f9", "174da353ba", "175d874a1f", "104c6deb7a", "1fdf93abc3"] },
  { text: "x".repeat(120), mask: 5, version: 7, rows: ["1fc7d187797f", "1050003d9241", "175d75153a5d", "17545e877b5d", "17417bfac75d", "1043291d9841", "1fd55555557f", "1521173400", "1050a9f06ace", "71f842ddfd2", "86000bf95f6", "1e862497347c", "15f9672ddcd2", "50ed968cb83", "1569e3bf95f6", "7aa47d2202d", "1b6bdc406a09", "18aec968cb83", "3ffd8d2232d", "1c9e6697347c", "ff9fdf06bf9", "111a091ddf12", "b56855f9756", "91cff17351c", "13fcedfddff2", "42b9fc8c923", "b7580ef96a6", "c14a572228d", "1edc13106959", "6139bc8c923", "cd2d782207d", "1511643736dc", "bdc07106959", "b03fa8ddd72", "1647cef96a6", "f11943736dc", "134a1dfddff2", "140b18c913", "1fc2675f9556", "10466312211d", "174649f06bf9", "174a0498ca73", "1747ba2221dd", "10473367358c", "1fd54ab068fa"] },
];
const hex = (matrix: boolean[][]) => matrix.map(row => BigInt(`0b${row.map(dark => dark ? "1" : "0").join("")}`).toString(16));

describe("device QR encoder", () => {
  it("matches the reference encoder module for module, versions 1, 4, 5 and 7", () => {
    for (const vector of VECTORS) {
      const matrix = qrMatrix(vector.text, vector.mask);
      expect(matrix.length, vector.text).toBe(vector.version * 4 + 17);
      expect(hex(matrix), vector.text).toEqual(vector.rows);
    }
  });
  it("chooses one of the eight masks by penalty and is deterministic", () => {
    const text = "https://torah.example.test/device#ABCDE23456";
    const chosen = hex(qrMatrix(text));
    expect(hex(qrMatrix(text))).toEqual(chosen);
    expect([0, 1, 2, 3, 4, 5, 6, 7].some(mask => JSON.stringify(hex(qrMatrix(text, mask))) === JSON.stringify(chosen))).toBe(true);
  });
  it("refuses text longer than version 10 holds", () => {
    expect(() => qrMatrix("a".repeat(QR_MAX_BYTES + 1))).toThrow(RangeError);
    expect(qrMatrix("a".repeat(QR_MAX_BYTES)).length).toBe(57);
  });
  it("draws dark runs as squares offset by the quiet zone", () => {
    expect(qrPath([[true, true, false, true]], 4)).toBe("M4 4h2v1h-2zM7 4h1v1h-1z");
  });
});
