// Lifts the main subject out of a picture: cutout <in.png> <out.png>
// Uses the subject detection built into macOS (Vision), so it runs offline and costs nothing.
import Foundation
import Vision
import CoreImage

let args = CommandLine.arguments
guard args.count == 3 else { fputs("usage: cutout <in> <out.png>\n", stderr); exit(2) }
guard let picture = CIImage(contentsOf: URL(fileURLWithPath: args[1])) else { fputs("cannot read \(args[1])\n", stderr); exit(1) }
let handler = VNImageRequestHandler(ciImage: picture)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let found = request.results?.first else { fputs("no subject found\n", stderr); exit(1) }
let lifted = try found.generateMaskedImage(ofInstances: found.allInstances, from: handler, croppedToInstancesExtent: false)
try CIContext().writePNGRepresentation(of: CIImage(cvPixelBuffer: lifted), to: URL(fileURLWithPath: args[2]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
