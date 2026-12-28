import re
from pathlib import Path

# Generated prose stays qualitative. Exact medians, sizes and RSS values live
# in the report tables, so these lines describe mechanisms and point there.
EN = {
    "limitations": (
        "Limitations: the benchmark ran on one M1 Pro machine. "
        "Every language received identical inputs and checked a common checksum. "
        "Each workload runs once inside its process. "
        "The timer starts before the first call, so each measurement includes JIT warmup and first-call effects. "
        "The median across processes still includes that cold-start cost. "
        "`results/summary.md` and `../index.html` publish run-to-run spread. "
        "Bun AOT compiles the same TypeScript with `bun compile --trim --no-compile-function-source --obfuscate`. "
        "The report tables compare Bun AOT with Bun JIT on hyperfine wall time, peak resident memory and per-workload medians. "
        "The AOT binary requires `libstdc++`. "
        "This benchmark covers CPU and CLI work, and it excludes network and database work."
    ),
    "aesgcm": (
        "AES-256-GCM: Go calls `crypto/aes` and `crypto/cipher`. "
        "Python, PHP, Elixir, Node and C++ call OpenSSL. "
        ".NET, the JVM and Bun take hardware AES paths where the platform offers them. "
        "RustCrypto `aes-gcm` on arm64 in this build takes a software path. "
        "`../index.html` gives the median for each language."
    ),
    "brotli": (
        "Brotli q4: Bun uses its own Brotli encoder. "
        "Bun and Bun AOT write larger compressed output than the other implementations on this input. "
        "Go runs the pure Go `andybalholm/brotli` library without CGO, so the Go median reflects that pure Go path. "
        "`../index.html` gives medians and compressed sizes for every language."
    ),
    "gzip": (
        "gzip: implementations set level 6 explicitly where their API allows a level. "
        "C# sets only `CompressionLevel.Optimal`. "
        "`../index.html` gives medians and compressed sizes for every language."
    ),
    "url": (
        "URL and query/form parsing: C++ parses URLs with its own parser. "
        "C# decodes with the standard library and splits pairs by hand, including the `+` to space conversion. "
        "The other languages use built-in form parsers. "
        "`../index.html` gives the median for each language."
    ),
    "encoding": (
        "Encoding, HTML, HMAC and matrix: most languages encode and decode base64 with built-in codecs. "
        "Rust uses the `base64` crate, and C++ ships its own codec. "
        "Every implementation validates UTF-8 with a built-in validator, while C++ uses a hand-written validator. "
        "`hmac` calls each language's HMAC-SHA256 library. "
        "`matmul` runs a naive i-j-k loop without BLAS. "
        "`../index.html` gives medians for `base64`, `html`, `hmac` and `matmul`."
    ),
    "go_regex": (
        "Go regex runs RE2 without backtracking. "
        "PHP `sha256` calls the slow standard library hash. "
        "Python and PHP run `hash` as an interpreter loop over the full input, so their medians carry interpreter overhead. "
        "`../index.html` gives the medians."
    ),
}

RU = {
    "limitations": (
        "Ограничения: стенд запускался на одной машине M1 Pro. "
        "Каждый язык получал одинаковые входные данные и сверял общий checksum. "
        "Каждый workload выполняется один раз внутри процесса. "
        "Таймер стартует до первого вызова, поэтому каждое измерение включает прогрев JIT и эффект первого вызова. "
        "Медиана по процессам сохраняет эту холодную стоимость в результате. "
        "`results/summary.md` и `../index.html` публикуют разброс по прогонам. "
        "Bun AOT компилирует тот же TypeScript командой `bun compile --trim --no-compile-function-source --obfuscate`. "
        "Таблицы отчёта сравнивают Bun AOT и Bun JIT по wall time hyperfine, пиковому RSS и медианам по workload'ам. "
        "Бинарь AOT требует `libstdc++`. "
        "Стенд измеряет CPU и CLI и исключает сетевую работу и работу с базами данных."
    ),
    "aesgcm": (
        "AES-256-GCM: Go вызывает `crypto/aes` и `crypto/cipher`. "
        "Python, PHP, Elixir, Node и C++ вызывают OpenSSL. "
        ".NET, JVM и Bun используют аппаратные пути AES, где платформа их предоставляет. "
        "RustCrypto `aes-gcm` на arm64 в этой сборке идёт программным путём. "
        "`../index.html` даёт медиану для каждого языка."
    ),
    "brotli": (
        "Brotli q4: Bun использует собственный энкодер Brotli. "
        "Bun и Bun AOT пишут на этом входе больший сжатый вывод, чем остальные реализации. "
        "Go запускает чистую Go-библиотеку `andybalholm/brotli` без CGO, поэтому медиана Go отражает этот pure-Go путь. "
        "`../index.html` даёт медианы и размеры сжатия для каждого языка."
    ),
    "gzip": (
        "gzip: реализации задают уровень 6 явно, где их API позволяет задать уровень. "
        "C# задаёт только `CompressionLevel.Optimal`. "
        "`../index.html` даёт медианы и размеры сжатия для каждого языка."
    ),
    "url": (
        "Разбор URL и query/form: C++ разбирает URL собственным парсером. "
        "C# декодирует стандартной библиотекой и разбирает пары вручную, включая преобразование `+` в пробел. "
        "Остальные языки используют штатные парсеры форм. "
        "`../index.html` даёт медиану для каждого языка."
    ),
    "encoding": (
        "Кодирование, HTML, HMAC и матрица: большинство языков кодируют и декодируют base64 штатными кодеками. "
        "Rust использует крейт `base64`, а C++ поставляет собственный кодек. "
        "Каждая реализация проверяет UTF-8 штатным валидатором, а C++ использует ручной валидатор. "
        "`hmac` вызывает HMAC-SHA256 библиотеку своего языка. "
        "`matmul` выполняет наивный цикл i-j-k без BLAS. "
        "`../index.html` даёт медианы для `base64`, `html`, `hmac` и `matmul`."
    ),
    "go_regex": (
        "Go regex использует RE2 без backtracking. "
        "PHP `sha256` вызывает медленный стандартный хэш библиотеки. "
        "Python и PHP выполняют `hash` циклом интерпретатора по всему входу, поэтому их медианы несут накладные расходы интерпретатора. "
        "`../index.html` даёт медианы."
    ),
}

EL = {
    "limitations": (
        "Περιορισμοί: το benchmark εκτελέστηκε σε ένα μηχάνημα M1 Pro. "
        "Κάθε γλώσσα έλαβε πανομοιότυπες εισόδους και έλεγξε ένα κοινό checksum. "
        "Κάθε workload εκτελείται μία φορά μέσα στη διεργασία του. "
        "Ο χρονομετρητής ξεκινά πριν από την πρώτη κλήση, οπότε κάθε μέτρηση περιλαμβάνει την προθέρμανση JIT και τα φαινόμενα πρώτης κλήσης. "
        "Η διάμεσος ανά διεργασία εξακολουθεί να περιλαμβάνει αυτό το κόστος ψυχρής εκκίνησης. "
        "`results/summary.md` και `../index.html` δημοσιεύουν τη διασπορά από εκτέλεση σε εκτέλεση. "
        "Το Bun AOT μεταγλωττίζει το ίδιο TypeScript με `bun compile --trim --no-compile-function-source --obfuscate`. "
        "Οι πίνακες της αναφοράς συγκρίνουν το Bun AOT με το Bun JIT στον χρόνο τοίχου hyperfine, στη μέγιστη μνήμη κάτοικο και στις διαμέσους ανά workload. "
        "Το δυαδικό αρχείο AOT απαιτεί `libstdc++`. "
        "Αυτό το benchmark καλύπτει εργασία CPU και CLI, και αποκλείει εργασία δικτύου και βάσεων δεδομένων."
    ),
    "aesgcm": (
        "AES-256-GCM: Η Go καλεί `crypto/aes` και `crypto/cipher`. "
        "Η Python, η PHP, η Elixir, η Node και η C++ καλούν OpenSSL. "
        "Το .NET, η JVM και η Bun χρησιμοποιούν διαδρομές AES υλικού όπου η πλατφόρμα τις προσφέρει. "
        "Το RustCrypto `aes-gcm` σε arm64 σε αυτή την έκδοση χρησιμοποιεί διαδρομή λογισμικού. "
        "`../index.html` δίνει τη διάμεσο για κάθε γλώσσα."
    ),
    "brotli": (
        "Brotli q4: Η Bun χρησιμοποιεί τον δικό της κωδικοποιητή Brotli. "
        "Η Bun και η Bun AOT γράφουν μεγαλύτερη συμπιεσμένη έξοδο από τις άλλες υλοποιήσεις σε αυτή την είσοδο. "
        "Η Go εκτελεί την καθαρή Go βιβλιοθήκη `andybalholm/brotli` χωρίς CGO, οπότε η διάμεσος της Go αντανακλά αυτή την καθαρή διαδρομή Go. "
        "`../index.html` δίνει διαμέσους και συμπιεσμένα μεγέθη για κάθε γλώσσα."
    ),
    "gzip": (
        "gzip: οι υλοποιήσεις ορίζουν ρητά επίπεδο 6 όπου το API τους επιτρέπει επίπεδο. "
        "Η C# ορίζει μόνο `CompressionLevel.Optimal`. "
        "`../index.html` δίνει διαμέσους και συμπιεσμένα μεγέθη για κάθε γλώσσα."
    ),
    "url": (
        "Ανάλυση URL και query/form: η C++ αναλύει URL με τον δικό της αναλυτή. "
        "Η C# αποκωδικοποιεί με την τυπική βιβλιοθήκη και διασπά τα ζεύγη χειροκίνητα, συμπεριλαμβανομένης της μετατροπής `+` σε κενό. "
        "Οι άλλες γλώσσες χρησιμοποιούν ενσωματωμένους αναλυτές φορμών. "
        "`../index.html` δίνει τη διάμεσο για κάθε γλώσσα."
    ),
    "encoding": (
        "Κωδικοποίηση, HTML, HMAC και πίνακας: οι περισσότερες γλώσσες κωδικοποιούν και αποκωδικοποιούν base64 με ενσωματωμένους κωδικοποιητές. "
        "Η Rust χρησιμοποιεί το crate `base64`, και η C++ διαθέτει τον δικό της κωδικοποιητή. "
        "Κάθε υλοποίηση επαληθεύει UTF-8 με ενσωματωμένο επικυρωτή, ενώ η C++ χρησιμοποιεί χειροποίητο επικυρωτή. "
        "Η `hmac` καλεί τη βιβλιοθήκη HMAC-SHA256 κάθε γλώσσας. "
        "Η `matmul` εκτελεί έναν απλό βρόχο i-j-k χωρίς BLAS. "
        "`../index.html` δίνει διαμέσους για `base64`, `html`, `hmac` και `matmul`."
    ),
    "go_regex": (
        "Η Go regex εκτελεί RE2 χωρίς αναδρομική οπισθοχώρηση. "
        "Η PHP `sha256` καλεί τον αργό hash της τυπικής βιβλιοθήκης. "
        "Η Python και η PHP εκτελούν το `hash` ως βρόχο διερμηνευτή σε όλη την είσοδο, οπότε οι διάμεσοί τους φέρουν επιβάρυνση διερμηνευτή. "
        "`../index.html` δίνει τις διαμέσους."
    ),
}

ZH = {
    "limitations": (
        "局限性: 本基准测试在一台 M1 Pro 机器上运行。 "
        "每种语言都收到相同的输入，并校验共同的校验和。 "
        "每项工作负载在其进程内运行一次。 "
        "计时器在第一次调用之前启动，因此每次测量都包含 JIT 预热和首次调用的影响。 "
        "跨进程的中位数仍包含这项冷启动成本。 "
        "`results/summary.md` 和 `../index.html` 公布了多次运行之间的波动。 "
        "Bun AOT 使用 `bun compile --trim --no-compile-function-source --obfuscate` 编译相同的 TypeScript。 "
        "报告表格比较了 Bun AOT 与 Bun JIT 在 hyperfine 墙钟时间、峰值常驻内存和各项工作负载中位数上的表现。 "
        "AOT 二进制文件需要 `libstdc++`。 "
        "本基准测试涵盖 CPU 和 CLI 工作，不包括网络和数据库工作。"
    ),
    "aesgcm": (
        "AES-256-GCM: Go 调用 `crypto/aes` 和 `crypto/cipher`。 "
        "Python、PHP、Elixir、Node 和 C++ 调用 OpenSSL。 "
        ".NET、JVM 和 Bun 在平台提供硬件 AES 时使用硬件 AES 路径。 "
        "RustCrypto `aes-gcm` 在此构建中于 arm64 上使用软件路径。 "
        "`../index.html` 给出了每种语言的中位数。"
    ),
    "brotli": (
        "Brotli q4: Bun 使用其自有的 Brotli 编码器。 "
        "在此输入下，Bun 和 Bun AOT 写出的压缩输出比其他实现更大。 "
        "Go 在不使用 CGO 的情况下运行纯 Go 的 `andybalholm/brotli` 库，因此 Go 的中位数反映了这条纯 Go 路径。 "
        "`../index.html` 给出了每种语言的中位数和压缩后大小。"
    ),
    "gzip": (
        "gzip: 各实现在 API 允许设置级别时显式设置级别 6。 "
        "C# 仅设置 `CompressionLevel.Optimal`。 "
        "`../index.html` 给出了每种语言的中位数和压缩后大小。"
    ),
    "url": (
        "URL 和 query/form 解析: C++ 使用其自有的解析器解析 URL。 "
        "C# 使用标准库解码，并手动拆分键值对，包括将 `+` 转换为空格。 "
        "其他语言使用内置的表单解析器。 "
        "`../index.html` 给出了每种语言的中位数。"
    ),
    "encoding": (
        "编码、HTML、HMAC 和矩阵: 大多数语言使用内置编解码器对 base64 进行编码和解码。 "
        "Rust 使用 `base64` 包，C++ 则自带编解码器。 "
        "每个实现都使用内置验证器校验 UTF-8，而 C++ 使用手写验证器。 "
        "`hmac` 调用各语言的 HMAC-SHA256 库。 "
        "`matmul` 在不使用 BLAS 的情况下运行朴素的 i-j-k 循环。 "
        "`../index.html` 给出了 `base64`、`html`、`hmac` 和 `matmul` 的中位数。"
    ),
    "go_regex": (
        "Go regex 使用 RE2 且不回溯。 "
        "PHP `sha256` 调用缓慢的标准库哈希。 "
        "Python 和 PHP 将 `hash` 作为解释器循环对完整输入运行，因此其中位数包含解释器开销。 "
        "`../index.html` 给出了中位数。"
    ),
}

KO = {
    "limitations": (
        "한계: 이 벤치마크는 M1 Pro 기계 한 대에서 실행되었습니다. "
        "모든 언어는 동일한 입력을 받았고 공통 체크섬을 확인했습니다. "
        "각 워크로드마다 프로세스 안에서 한 번씩 실행됩니다. "
        "타이머는 첫 번째 호출 전에 시작되므로, 각 측정에는 JIT 웜업과 첫 번째 호출의 영향이 포함됩니다. "
        "프로세스 간 중앙값에도 이 콜드 스타트 비용이 그대로 포함됩니다. "
        "`results/summary.md`와 `../index.html`에 실행 간 편차가 게시됩니다. "
        "Bun AOT는 `bun compile --trim --no-compile-function-source --obfuscate`로 동일한 TypeScript를 컴파일합니다. "
        "보고서 표는 hyperfine 벽시계 시간, 피크 RSS, 워크로드별 중앙값에서 Bun AOT와 Bun JIT를 비교합니다. "
        "AOT 바이너리에는 `libstdc++`가 필요합니다. "
        "이 벤치마크는 CPU와 CLI 작업을 다루며 네트워크와 데이터베이스 작업은 제외합니다."
    ),
    "aesgcm": (
        "AES-256-GCM: Go는 `crypto/aes`와 `crypto/cipher`를 호출합니다. "
        "Python, PHP, Elixir, Node, C++는 OpenSSL을 호출합니다. "
        ".NET, JVM, Bun은 플랫폼이 제공하는 경우 하드웨어 AES 경로를 사용합니다. "
        "이 빌드에서 RustCrypto `aes-gcm`은 arm64에서 소프트웨어 경로를 사용합니다. "
        "`../index.html`에 언어별 중앙값이 주어집니다."
    ),
    "brotli": (
        "Brotli q4: Bun은 자체 Brotli 인코더를 사용합니다. "
        "이 입력에서는 Bun과 Bun AOT가 다른 구현체보다 더 큰 압축 출력을 씁니다. "
        "Go는 CGO 없이 순수 Go인 `andybalholm/brotli` 라이브러리를 실행하므로 Go 중앙값은 그 순수 Go 경로를 반영합니다. "
        "`../index.html`에 언어별 중앙값과 압축 크기가 주어집니다."
    ),
    "gzip": (
        "gzip: 구현체들은 API가 수준을 허용하는 경우 수준 6을 명시적으로 설정합니다. "
        "C#는 `CompressionLevel.Optimal`만 설정합니다. "
        "`../index.html`에 언어별 중앙값과 압축 크기가 주어집니다."
    ),
    "url": (
        "URL과 query/form 파싱: C++는 자체 파서로 URL을 파싱합니다. "
        "C#는 표준 라이브러리로 디코딩하고 `+`를 공백으로 변환하는 것을 포함해 쌍을 수동으로 나눕니다. "
        "다른 언어들은 내장 폼 파서를 사용합니다. "
        "`../index.html`에 언어별 중앙값이 주어집니다."
    ),
    "encoding": (
        "인코딩, HTML, HMAC, 행렬: 대부분의 언어는 내장 코덱으로 base64를 인코딩하고 디코딩합니다. "
        "Rust는 `base64` 크레이트를 사용하고, C++는 자체 코덱을 제공합니다. "
        "모든 구현체는 내장 검증자로 UTF-8을 검증하는 반면, C++는 직접 작성한 검증자를 사용합니다. "
        "`hmac`은 언어별 HMAC-SHA256 라이브러리를 호출합니다. "
        "`matmul`은 BLAS 없이 순수한 i-j-k 루프를 실행합니다. "
        "`../index.html`에 `base64`, `html`, `hmac`, `matmul`의 중앙값이 주어집니다."
    ),
    "go_regex": (
        "Go regex는 백트래킹 없이 RE2를 실행합니다. "
        "PHP `sha256`은 느린 표준 라이브러리 해시를 호출합니다. "
        "Python과 PHP는 전체 입력에 대해 인터프리터 루프로 `hash`를 실행하므로, 중앙값에 인터프리터 오버헤드가 포함됩니다. "
        "`../index.html`에 중앙값이 주어집니다."
    ),
}

JA = {
    "limitations": (
        "制限: このベンチマークは M1 Pro マシンで実行されました。 "
        "すべての言語は同じ入力を受け取り、共通のチェックサムを確認しました。 "
        "各ワークロードはプロセス内で一度だけ実行されます。 "
        "タイマーは最初の呼び出しの前に開始するため、各測定には JIT ウォームアップと初回呼び出しの影響が含まれます。 "
        "プロセスをまたぐ中央値にもこのコールドスタートのコストが含まれます。 "
        "`results/summary.md` と `../index.html` に実行間のばらつきが公表されています。 "
        "Bun AOT は `bun compile --trim --no-compile-function-source --obfuscate` で同じ TypeScript をコンパイルします。 "
        "レポートの表では、hyperfine のウォール時間、ピーク RSS、ワークロードごとの中央値で Bun AOT と Bun JIT を比較します。 "
        "AOT バイナリには `libstdc++` が必要です。 "
        "このベンチマークは CPU と CLI の作業をカバーし、ネットワークとデータベースの作業は対象外です。"
    ),
    "aesgcm": (
        "AES-256-GCM: Go は `crypto/aes` と `crypto/cipher` を呼びます。 "
        "Python、PHP、Elixir、Node、C++ は OpenSSL を呼びます。 "
        ".NET、JVM、Bun はプラットフォームが提供する場合にハードウェア AES の経路を使います。 "
        "このビルドでは RustCrypto `aes-gcm` が arm64 でソフトウェアの経路を使います。 "
        "`../index.html` に言語ごとの中央値が示されています。"
    ),
    "brotli": (
        "Brotli q4: Bun は独自の Brotli エンコーダを使用します。 "
        "この入力では Bun と Bun AOT が他の実装より大きい圧縮出力を書きます。 "
        "Go は CGO なしで純 Go の `andybalholm/brotli` ライブラリを実行するため、Go の中央値はその純 Go の経路を反映します。 "
        "`../index.html` に言語ごとの中央値と圧縮サイズが示されています。"
    ),
    "gzip": (
        "gzip: 実装は API がレベルを許す場合にレベル 6 を明示的に設定します。 "
        "C# は `CompressionLevel.Optimal` だけを設定します。 "
        "`../index.html` に言語ごとの中央値と圧縮サイズが示されています。"
    ),
    "url": (
        "URL と query/form のパース: C++ は独自のパーサで URL をパースします。 "
        "C# は標準ライブラリでデコードし、`+` から空白への変換を含めてペアを手作業で分割します。 "
        "他の言語は組み込みのフォームパーサを使用します。 "
        "`../index.html` に言語ごとの中央値が示されています。"
    ),
    "encoding": (
        "エンコーディング、HTML、HMAC、行列: ほとんどの言語は組み込みコーデックで base64 をエンコードおよびデコードします。 "
        "Rust は `base64` クレートを使用し、C++ は独自のコーデックを提供します。 "
        "すべての実装は組み込みバリデータで UTF-8 を検証しますが、C++ は手書きのバリデータを使用します。 "
        "`hmac` は各言語の HMAC-SHA256 ライブラリを呼びます。 "
        "`matmul` は BLAS なしで素朴な i-j-k ループを実行します。 "
        "`../index.html` に `base64`、`html`、`hmac`、`matmul` の中央値が示されています。"
    ),
    "go_regex": (
        "Go regex はバックトラッキングなしで RE2 を実行します。 "
        "PHP `sha256` は遅い標準ライブラリのハッシュを呼びます。 "
        "Python と PHP は完全な入力に対してインタプリタループで `hash` を実行するため、中央値にインタプリタのオーバーヘッドが含まれます。 "
        "`../index.html` に中央値が示されています。"
    ),
}

ES = {
    "limitations": (
        "Limitaciones: el benchmark se ejecutó en una máquina M1 Pro. "
        "Cada lenguaje recibió entradas idénticas y comprobó una suma de verificación común. "
        "Cada carga de trabajo se ejecuta una vez dentro de su proceso. "
        "El temporizador arranca antes de la primera llamada, así que cada medición incluye el calentamiento de JIT y los efectos de la primera llamada. "
        "La mediana entre procesos sigue incluyendo ese coste de arranque en frío. "
        "`results/summary.md` y `../index.html` publican la dispersión entre ejecuciones. "
        "Bun AOT compila el mismo TypeScript con `bun compile --trim --no-compile-function-source --obfuscate`. "
        "Las tablas del informe comparan Bun AOT con Bun JIT en tiempo de pared de hyperfine, memoria residente pico y medianas por carga de trabajo. "
        "El binario AOT requiere `libstdc++`. "
        "Este benchmark cubre trabajo de CPU y CLI, y excluye el trabajo de red y de base de datos."
    ),
    "aesgcm": (
        "AES-256-GCM: Go llama a `crypto/aes` y `crypto/cipher`. "
        "Python, PHP, Elixir, Node y C++ llaman a OpenSSL. "
        ".NET, la JVM y Bun usan rutas AES por hardware donde la plataforma las ofrece. "
        "RustCrypto `aes-gcm` en arm64 en esta compilación sigue una ruta de software. "
        "`../index.html` da la mediana de cada lenguaje."
    ),
    "brotli": (
        "Brotli q4: Bun usa su propio codificador Brotli. "
        "Bun y Bun AOT escriben una salida comprimida mayor que las demás implementaciones con esta entrada. "
        "Go ejecuta la biblioteca `andybalholm/brotli` en Go puro sin CGO, así que la mediana de Go refleja esa ruta en Go puro. "
        "`../index.html` da las medianas y los tamaños comprimidos de cada lenguaje."
    ),
    "gzip": (
        "gzip: las implementaciones fijan el nivel 6 de forma explícita donde su API permite un nivel. "
        "C# fija solo `CompressionLevel.Optimal`. "
        "`../index.html` da las medianas y los tamaños comprimidos de cada lenguaje."
    ),
    "url": (
        "Análisis de URL y query/form: C++ analiza las URL con su propio analizador. "
        "C# decodifica con la biblioteca estándar y divide los pares a mano, incluida la conversión de `+` a espacio. "
        "Los demás lenguajes usan analizadores de formularios integrados. "
        "`../index.html` da la mediana de cada lenguaje."
    ),
    "encoding": (
        "Codificación, HTML, HMAC y matriz: la mayoría de los lenguajes codifica y decodifica base64 con códecs integrados. "
        "Rust usa el crate `base64`, y C++ incluye su propio códec. "
        "Cada implementación valida UTF-8 con un validador integrado, mientras que C++ usa un validador escrito a mano. "
        "`hmac` llama a la biblioteca HMAC-SHA256 de cada lenguaje. "
        "`matmul` ejecuta un bucle ingenuo i-j-k sin BLAS. "
        "`../index.html` da las medianas de `base64`, `html`, `hmac` y `matmul`."
    ),
    "go_regex": (
        "Go regex ejecuta RE2 sin backtracking. "
        "PHP `sha256` llama al lento hash de la biblioteca estándar. "
        "Python y PHP ejecutan `hash` como un bucle de intérprete sobre toda la entrada, así que sus medianas llevan la sobrecarga del intérprete. "
        "`../index.html` da las medianas."
    ),
}

# Each pattern matches both the old numeric line and the new qualitative
# line, so rerunning the script leaves the files unchanged.
PATTERNS = {
    "en": {
        "limitations": r"^Limitations:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^URL and query/form parsing.*$",
        "encoding": r"^Encoding, HTML, HMAC and matrix.*$",
        "go_regex": r"Go regex (?:uses|runs) RE2 without backtracking.*$",
    },
    "ru": {
        "limitations": r"^Ограничения:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^Разбор URL и query/form.*$",
        "encoding": r"^Кодирование, HTML, HMAC и матрица.*$",
        "go_regex": r"Go regex использует RE2 без backtracking.*$",
    },
    "el": {
        "limitations": r"^Περιορισμοί:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^Ανάλυση URL και query/form.*$",
        "encoding": r"^Κωδικοποίηση, HTML, HMAC και πίνακας.*$",
        "go_regex": r"Η Go regex εκτελεί RE2.*$",
    },
    "zh": {
        "limitations": r"^局限性:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^URL 和 query/form 解析.*$",
        "encoding": r"^编码、HTML、HMAC 和矩阵.*$",
        "go_regex": r"Go regex 使用 RE2 且不回溯.*$",
    },
    "ko": {
        "limitations": r"^한계:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^URL과 query/form 파싱.*$",
        "encoding": r"^인코딩, HTML, HMAC, 행렬.*$",
        "go_regex": r"Go regex.*$",
    },
    "ja": {
        "limitations": r"^制限:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^URL と query/form のパース.*$",
        "encoding": r"^エンコーディング、HTML、HMAC、行列.*$",
        "go_regex": r"Go regex.*$",
    },
    "es": {
        "limitations": r"^Limitaciones:.*$",
        "aesgcm": r"^AES-256-GCM.*$",
        "brotli": r"^Brotli q4.*$",
        "gzip": r"^gzip.*$",
        "url": r"^Análisis de URL y query/form.*$",
        "encoding": r"^Codificación, HTML, HMAC y matriz.*$",
        "go_regex": r"Go regex ejecuta RE2 sin backtracking.*$",
    },
}

TEXTS = {"en": EN, "ru": RU, "el": EL, "zh": ZH, "ko": KO, "ja": JA, "es": ES}

for lang, path in [
    ("en", Path("micro/README.md")),
    ("ru", Path("micro/README.ru.md")),
    ("el", Path("micro/README.el.md")),
    ("zh", Path("micro/README.zh.md")),
    ("ko", Path("micro/README.ko.md")),
    ("ja", Path("micro/README.ja.md")),
    ("es", Path("micro/README.es.md")),
]:
    s = path.read_text()
    for key, pattern in PATTERNS[lang].items():
        new = TEXTS[lang][key]
        s, count = re.subn(pattern, lambda _, new=new: new, s, count=1, flags=re.M)
        assert count == 1, f"{lang}: {key} not found"
    path.write_text(s)
print("micro README synced")
