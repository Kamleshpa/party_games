// Counts the faces and people in pictures, and reads any text on them, for scripts/pick-scenes.mjs,
// with macOS's built-in Vision framework.
// Reads "key<TAB>url" lines on stdin and writes one JSON line per picture:
//   {"k": key, "faces": [[x, y, w, h], ...], "people": [[x, y, w, h], ...], "text": [["words", confidence], ...]}
//   (boxes as fractions of the picture)
// Pictures are only held in memory, never saved.
import Foundation
import ImageIO
import Vision

let lines = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
  .split(separator: "\n").map { String($0) }
let lock = NSLock()
let group = DispatchGroup()
let slots = DispatchSemaphore(value: 8)
let session = URLSession(configuration: .ephemeral)

func boxes(_ found: [VNDetectedObjectObservation]?) -> [[Double]] {
  return (found ?? []).map { o in
    let b = o.boundingBox
    return [b.origin.x, b.origin.y, b.size.width, b.size.height].map { (Double($0) * 1000).rounded() / 1000 }
  }
}

func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj) else { return }
  lock.lock()
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data([10]))
  lock.unlock()
}

for line in lines {
  let parts = line.split(separator: "\t", maxSplits: 1).map(String.init)
  guard parts.count == 2, let url = URL(string: parts[1]) else { continue }
  let key = parts[0]
  slots.wait()
  group.enter()
  session.dataTask(with: url) { data, response, error in
    defer {
      slots.signal()
      group.leave()
    }
    guard let data = data, (response as? HTTPURLResponse)?.statusCode == 200,
      let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
      emit(["k": key, "err": error?.localizedDescription ?? "could not load"])
      return
    }
    let faces = VNDetectFaceRectanglesRequest()
    let people = VNDetectHumanRectanglesRequest()
    people.upperBodyOnly = false
    let text = VNRecognizeTextRequest()
    text.recognitionLevel = .accurate
    text.usesLanguageCorrection = false
    do {
      try VNImageRequestHandler(cgImage: image, options: [:]).perform([faces, people, text])
    } catch {
      emit(["k": key, "err": "vision failed"])
      return
    }
    let words: [[Any]] = (text.results ?? []).compactMap { o in
      guard let best = o.topCandidates(1).first else { return nil }
      return [best.string, (Double(best.confidence) * 100).rounded() / 100]
    }
    emit(["k": key, "faces": boxes(faces.results), "people": boxes(people.results), "text": words])
  }.resume()
}
group.wait()
