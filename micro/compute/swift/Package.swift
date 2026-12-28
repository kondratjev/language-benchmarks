// swift-tools-version: 6.1
import PackageDescription

let package = Package(
    name: "Bench",
    dependencies: [
        .package(url: "https://github.com/attaswift/BigInt.git", from: "6.0.0"),
        .package(url: "https://github.com/nnabeyang/swift-msgpack.git", from: "1.2.1"),
        .package(url: "https://github.com/ajevans99/swift-json-schema.git", from: "0.16.0"),
        .package(url: "https://github.com/apple/swift-crypto.git", from: "3.0.0"),
        .package(url: "https://github.com/adam-fowler/compress-nio.git", from: "1.0.0"),
        .package(url: "https://github.com/apple/swift-nio.git", from: "2.40.0"),
    ],
    targets: [
        .systemLibrary(name: "CBrotli", path: "Sources/CBrotli"),
        .executableTarget(
            name: "Bench",
            dependencies: [
                .product(name: "BigInt", package: "BigInt"),
                .product(name: "SwiftMsgpack", package: "swift-msgpack"),
                .product(name: "JSONSchema", package: "swift-json-schema"),
                .product(name: "Crypto", package: "swift-crypto"),
                .product(name: "CompressNIO", package: "compress-nio"),
                .product(name: "NIOCore", package: "swift-nio"),
                "CBrotli",
            ],
            path: "Sources/Bench"
        )
    ]
)
