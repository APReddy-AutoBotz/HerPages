// Reads the words in a picture with the Mac's own reader, one line of the picture on each line of the answer.
// The iPhone journey uses it to say which of her words can be read in a picture that the phone kept of the app.
// Usage: read-words path/to/picture
import Foundation
import ImageIO
import Vision

func stop(_ why: String, _ code: Int32) -> Never {
  FileHandle.standardError.write((why + "\n").data(using: .utf8)!)
  exit(code)
}

guard CommandLine.arguments.count == 2 else { stop("Usage: read-words path/to/picture", 64) }
let file = URL(fileURLWithPath: CommandLine.arguments[1])
guard let source = CGImageSourceCreateWithURL(file as CFURL, nil), let picture = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
  stop("The Mac cannot open this picture: \(file.path)", 2)
}
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
// Her words are read as they stand: nothing is corrected towards a dictionary.
request.usesLanguageCorrection = false
do {
  try VNImageRequestHandler(cgImage: picture, options: [:]).perform([request])
} catch {
  stop("The Mac could not read this picture: \(error)", 3)
}
for line in request.results ?? [] {
  if let read = line.topCandidates(1).first { print(read.string) }
}
