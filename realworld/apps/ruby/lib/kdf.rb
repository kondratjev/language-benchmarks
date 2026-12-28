require "json"
require "bcrypt"
require "argon2"

# Password KDF handlers, mirroring Go kdf.go. Both are bounded by a shared
# semaphore of 8 concurrent computations per process.
module KdfHandlers
  KDF_MAX = 8
  # Go argon2id.Params{Memory: 16*1024 KiB, Iterations: 2, Parallelism: 1}.
  # ruby-argon2 m_cost is log2(memory KiB): 1 << 14 = 16384 KiB.
  ARGON2_T_COST = 2
  ARGON2_M_COST = 14
  ARGON2_P_COST = 1

  @kdf_mutex = Mutex.new
  @kdf_cond = ConditionVariable.new
  @kdf_in_use = 0

  class << self
    def acquire
      @kdf_mutex.synchronize do
        @kdf_cond.wait(@kdf_mutex) while @kdf_in_use >= KDF_MAX
        @kdf_in_use += 1
      end
    end

    def release
      @kdf_mutex.synchronize do
        @kdf_in_use -= 1
        @kdf_cond.signal
      end
    end

    def with_slot
      acquire
      begin
        yield
      ensure
        release
      end
    end

    def password_from_body(raw)
      req = JSON.parse(raw)
      pw = req["password"] if req.is_a?(Hash)
      (pw.is_a?(String) && !pw.empty?) ? pw : nil
    rescue StandardError
      nil
    end
  end

  # POST /password {password}: bcrypt cost 10, create + verify.
  def handle_password
    request.body.rewind
    pw = KdfHandlers.password_from_body(request.body.read || "")
    return error_json(400, "bad request") if pw.nil?

    KdfHandlers.with_slot do
      begin
        hash = BCrypt::Password.create(pw, cost: 10).to_s
      rescue StandardError
        return error_json(500, "hash error")
      end
      begin
        return error_json(500, "verify error") unless BCrypt::Password.new(hash) == pw
      rescue StandardError
        return error_json(500, "verify error")
      end
    end
    status 200
    content_type :json
    '{"ok":true}'
  end

  # POST /argon2 {password}: Argon2id t=2, m=16384 KiB (m_cost 14), p=1.
  def handle_argon2
    request.body.rewind
    pw = KdfHandlers.password_from_body(request.body.read || "")
    return error_json(400, "bad request") if pw.nil?

    KdfHandlers.with_slot do
      begin
        hash = Argon2::Password.create(pw, t_cost: ARGON2_T_COST, m_cost: ARGON2_M_COST, p_cost: ARGON2_P_COST)
      rescue StandardError
        return error_json(500, "hash error")
      end
      begin
        return error_json(500, "verify error") unless Argon2::Password.verify_password(pw, hash)
      rescue StandardError
        return error_json(500, "verify error")
      end
    end
    status 200
    content_type :json
    '{"ok":true}'
  end
end
