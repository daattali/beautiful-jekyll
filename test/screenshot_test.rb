# frozen_string_literal: true

# Tests for script/screenshot, on a site built here: pages of known height, no Jekyll build.
# Needs Chrome; without it, the tests that shoot are skipped (CI's ubuntu runner has it).
# Run: ruby test/screenshot_test.rb (script/check runs it).

require "minitest/autorun"
require "fileutils"
require "open3"
require "tmpdir"

class ScreenshotTest < Minitest::Test
  SCRIPT = File.expand_path("../script/screenshot", __dir__)

  def seite(hoehe)
    %(<!DOCTYPE html><html><body style="margin:0"><div style="height:#{hoehe}px"></div></body></html>)
  end

  def screenshot(*args)
    Dir.mktmpdir do |dir|
      site = File.join(dir, "site")
      FileUtils.mkdir_p(File.join(site, "2026-12-07-probe"))
      FileUtils.mkdir_p(File.join(site, "turniere"))
      File.write(File.join(site, "2026-12-07-probe", "index.html"), seite(3000))
      File.write(File.join(site, "turniere", "index.html"), seite(1200))
      ziel = File.join(dir, "bild.png")
      out, status = Open3.capture2e(SCRIPT, "--site", site, *args, ziel)
      skip "no Chrome" if out.include?("no Chrome found")
      size = File.exist?(ziel) ? File.binread(ziel, 24)[16, 8].unpack("NN") : nil
      [status.exitstatus, out, size]
    end
  end

  def test_shoots_a_post_as_tall_as_its_page
    status, out, size = screenshot("_posts/2026-12-07-probe.md")
    assert_equal 0, status, out
    assert_equal [1280, 3000], size
    assert_equal "", out.lines.reject { |l| l.include?(": 1280x") }.join, "output besides the image line"
  end

  def test_shoots_a_url_path
    status, out, size = screenshot("/turniere/")
    assert_equal 0, status, out
    assert_equal [1280, 1200], size
  end

  def test_fails_on_a_page_the_site_does_not_have
    status, out, size = screenshot("/gibtsnicht/")
    assert_equal 1, status
    assert_includes out, "/gibtsnicht/: not found"
    assert_nil size
  end

  def test_rejects_a_page_that_is_neither_post_nor_path
    _, status = Open3.capture2e(SCRIPT, "turniere", "bild.png")
    assert_equal 2, status.exitstatus
  end
end
