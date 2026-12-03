import Foundation
import PDFKit
import UIKit

@objc(PDFExtractorModule)
class PDFExtractorModule: NSObject {

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  /// Draw one page (numbered from 1) as a PNG `width` pixels wide, so the app can show the page a reply cited.
  /// Only the newest page is kept: each render clears the ones before it.
  @objc
  func renderPage(_ filePath: String, page: Double, width: Double, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      let url = filePath.hasPrefix("file://") ? URL(string: filePath) : URL(fileURLWithPath: filePath)
      guard let url = url, let document = PDFDocument(url: url) else {
        reject("PDF_ERROR", "Could not open PDF file", nil as NSError?)
        return
      }
      let index = Int(page) - 1
      guard index >= 0, index < document.pageCount, let pdfPage = document.page(at: index) else {
        reject("PDF_PAGE", "There is no page \(Int(page))", nil as NSError?)
        return
      }
      let bounds = pdfPage.bounds(for: .mediaBox)
      let w = min(max(width, 200), 2000)
      let h = min(max(1, w * bounds.height / max(bounds.width, 1)), 4000)
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      let image = UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: format).image { ctx in
        UIColor.white.setFill()
        ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        ctx.cgContext.translateBy(x: 0, y: h)
        ctx.cgContext.scaleBy(x: w / bounds.width, y: -h / bounds.height)
        pdfPage.draw(with: .mediaBox, to: ctx.cgContext)
      }
      do {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("pdf-pages")
        try? FileManager.default.removeItem(at: dir)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        // A new name each time, so the image view does not show a cached older page.
        let out = dir.appendingPathComponent("page-\(Int(Date().timeIntervalSince1970 * 1000)).png")
        guard let data = image.pngData() else {
          reject("PDF_ERROR", "Could not encode the page", nil as NSError?)
          return
        }
        try data.write(to: out)
        resolve(["uri": out.absoluteString, "width": Int(w), "height": Int(h)])
      } catch {
        reject("PDF_ERROR", "Failed to draw the page: \(error.localizedDescription)", error as NSError)
      }
    }
  }

  @objc
  // swiftlint:disable:next cyclomatic_complexity
  func extractText(_ filePath: String, maxChars: Double, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      print("[PDFExtractor] Received filePath: \(filePath)")

      // Parse the file path as a URL
      var url: URL?
      if filePath.hasPrefix("file://") {
        url = URL(string: filePath)
      } else {
        url = URL(fileURLWithPath: filePath)
      }

      guard let url = url else {
        reject("PDF_ERROR", "Invalid file path: \(filePath)", nil as NSError?)
        return
      }

      print("[PDFExtractor] Parsed URL: \(url.path)")
      print("[PDFExtractor] URL scheme: \(url.scheme ?? "none")")

      // For security-scoped resources (files from document picker), we need to request access
      let didStartAccessing = url.startAccessingSecurityScopedResource()
      print("[PDFExtractor] Security-scoped access: \(didStartAccessing)")

      // Check if file exists
      let fileManager = FileManager.default
      var isDirectory: ObjCBool = false
      let exists = fileManager.fileExists(atPath: url.path, isDirectory: &isDirectory)
      print("[PDFExtractor] File exists: \(exists), isDirectory: \(isDirectory.boolValue)")

      if !exists {
        // Try alternate path without file:// prefix components
        let alternatePath = url.path
        let alternateExists = fileManager.fileExists(atPath: alternatePath, isDirectory: &isDirectory)
        print("[PDFExtractor] Alternate path exists: \(alternateExists)")
      }

      defer {
        if didStartAccessing {
          url.stopAccessingSecurityScopedResource()
        }
      }

      // Check if file is readable
      let isReadable = fileManager.isReadableFile(atPath: url.path)
      print("[PDFExtractor] File is readable: \(isReadable)")

      // Attempt to open the PDF document
      guard let document = PDFDocument(url: url) else {
        // Try to get more specific error info
        let pathExtension = url.pathExtension.lowercased()
        var errorMessage = "Could not open PDF file"

        if !exists {
          errorMessage = "File does not exist at path: \(url.path)"
        } else if !isReadable {
          errorMessage = "File is not readable (permission denied): \(url.path)"
        } else if pathExtension != "pdf" {
          errorMessage = "File extension '\(pathExtension)' is not PDF"
        } else {
          // File exists and is readable but PDFKit couldn't open it
          // Try to read first few bytes to verify it's a PDF
          do {
            let data = try Data(contentsOf: url, options: .mappedIfSafe)
            let firstBytes = data.prefix(8)
            let header = firstBytes.map { String(format: "%02X", $0) }.joined(separator: " ")
            print("[PDFExtractor] File header (hex): \(header)")

            if data.count < 5 {
              errorMessage = "File is too small to be a valid PDF: \(data.count) bytes"
            } else if let asciiData = "%PDF-".data(using: .ascii), !data.prefix(5).elementsEqual(asciiData) {
              errorMessage = "File does not have valid PDF header. Got: \(header)"
            } else {
              errorMessage = "PDFKit could not parse the PDF file. File size: \(data.count) bytes"
            }
          } catch {
            errorMessage = "Could not read file data: \(error.localizedDescription)"
          }
        }

        print("[PDFExtractor] Error: \(errorMessage)")
        reject("PDF_ERROR", errorMessage, nil as NSError?)
        return
      }

      print("[PDFExtractor] Successfully opened PDF with \(document.pageCount) pages")

      let limit = Int(maxChars)
      var fullText = ""
      for pageIndex in 0..<document.pageCount {
        if let page = document.page(at: pageIndex), let pageText = page.string {
          // A form feed inside the text would read as a page break and shift every later page number.
          fullText += pageText.replacingOccurrences(of: "\u{000C}", with: " ")
        }
        // A form feed ends every page, empty ones too, so the JS side can count pages.
        fullText += "\u{000C}"

        if fullText.count >= limit {
          fullText = String(fullText.prefix(limit))
          fullText += "\n\n... [Extracted \(pageIndex + 1) of \(document.pageCount) pages]"
          break
        }
      }

      print("[PDFExtractor] Extracted \(fullText.count) characters")
      resolve(fullText)
    }
  }
}
