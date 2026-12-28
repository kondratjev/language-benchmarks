module SseHandlers
  # Mirrors Go compute.go events(): tick 0 immediately, then one frame every
  # 250ms until the client disconnects.
  def handle_events
    content_type "text/event-stream"
    headers "Cache-Control" => "no-cache"
    stream do |out|
      tick = 0
      begin
        loop do
          out << "data: {\"tick\":#{tick}}\n\n"
          tick += 1
          sleep 0.25
        end
      rescue IOError, Errno::EPIPE, Errno::ECONNRESET
        nil
      end
    end
  end
end
