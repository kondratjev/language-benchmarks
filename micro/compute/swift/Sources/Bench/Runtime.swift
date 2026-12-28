private let sortN = 2_000_000
private let allocN = 500_000
private let spawnN = 100_000

func sortBench() -> UInt64 {
    var arr = [UInt32]()
    arr.reserveCapacity(sortN)
    var x: UInt32 = 2463534242
    for _ in 0..<sortN {
        x ^= x << 13
        x ^= x >> 17
        x ^= x << 5
        arr.append(x)
    }
    arr.sort()
    return arr.reduce(UInt64(0)) { $0 + UInt64($1) }
}

func allocBench() -> Int {
    struct Rec {
        let id: Int
        let v: Int
    }
    var total = 0
    for _ in 0..<10 {
        var recs = [Rec]()
        recs.reserveCapacity(allocN)
        for i in 0..<allocN {
            recs.append(Rec(id: i, v: (i * 17) % 1000))
        }
        total = 0
        for r in recs where r.id % 2 == 0 {
            total += r.v
        }
    }
    return total
}

func spawnBench() async -> Int {
    await withTaskGroup(of: Int.self) { group in
        for i in 0..<spawnN {
            group.addTask {
                (i * 31 + 7) % 1000
            }
        }
        var total = 0
        for await v in group {
            total += v
        }
        return total
    }
}
