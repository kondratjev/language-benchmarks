# 2 cluster workers (one per vCPU; Ruby's GVL makes threads within a worker
# mostly useful for IO overlap, native gems may release the GVL for compute).
workers 2
threads 1, 1024
bind "tcp://0.0.0.0:8000"
