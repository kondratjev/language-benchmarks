fn main() {
    tonic_prost_build::configure()
        .build_server(true)
        .build_client(false)
        .compile_protos(&["events.proto"], &["."])
        .unwrap();
    println!("cargo:rerun-if-changed=events.proto");
}
