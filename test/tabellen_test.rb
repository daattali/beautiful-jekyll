# frozen_string_literal: true

# Tests for script/tabellen against recorded swisschess.ch group pages (test/fixtures/*.html,
# recorded with test/fixtures/aufnehmen). Run: ruby test/tabellen_test.rb (script/check runs it).

require "minitest/autorun"
require "tmpdir"
load File.expand_path("../script/tabellen", __dir__)

class TabellenTest < Minitest::Test
  def seite(name)
    nuxt_state(File.read(File.expand_path("fixtures/#{name}.html", __dir__)), name)
  end

  def team(wettbewerb, jahr, nummer)
    Team.new(wettbewerb: wettbewerb, jahr: jahr, nummer: nummer, liga: "L", gruppe: "G")
  end

  def test_laufende_gruppe_ist_zwischentabelle
    tabelle = auswerten(seite("sgm-laufend"), team("sgm", 2027, 1))
    assert_equal 8, tabelle[:ranking].size
    assert_equal [7, 2, false], tabelle.values_at(:runden, :gespielt, :schluss)
    assert_equal tabelle[:ranking].map { |t| t["rank"] }.sort, tabelle[:ranking].map { |t| t["rank"] }
  end

  def test_spielfrei_faellt_weg_und_namen_sind_getrimmt
    tabelle = auswerten(seite("smm-spielfrei"), team("smm", 2026, 3))
    namen = tabelle[:ranking].map { |t| t["name"] }
    assert_equal 7, namen.size
    refute namen.any? { |n| n.casecmp?("spielfrei") }
    assert_equal namen.map(&:strip), namen
    assert_equal [7, 7, true], tabelle.values_at(:runden, :gespielt, :schluss)
  end

  def test_doppelrunde_ist_nach_allen_paarungen_schlusstabelle
    tabelle = auswerten(seite("smm-doppelrunde"), team("smm", 2023, 3))
    assert_equal 4, tabelle[:ranking].size
    assert_equal [6, 6, true], tabelle.values_at(:runden, :gespielt, :schluss)
  end

  def test_falsche_gruppe_fehlt_st_gallen
    fehler = assert_raises(Fehler) { auswerten(seite("sgm-laufend"), team("sgm", 2027, 9)) }
    assert_match "St. Gallen 9 fehlt in der Rangliste", fehler.message
  end

  def test_seite_ohne_nuxt_data
    assert_raises(Fehler) { nuxt_state("<html></html>", "leer") }
  end

  def test_state_ohne_rangliste_oder_paarungen
    assert_raises(Fehler) { rangliste({}, "leer") }
    assert_raises(Fehler) { paarungen({}, "leer") }
  end

  def test_neue_saison_mit_ligen_fehlt
    state = seite("sgm-laufend")
    assert_equal [2027], fehlende_saisons("sgm", state, "u", 2026)
    assert_equal [], fehlende_saisons("sgm", state, "u", 2027)
  end

  def test_neue_saison_ohne_ligen_zaehlt_nicht
    # swisschess lists SMM 2027 before its leagues are drawn.
    assert_equal [], fehlende_saisons("smm", seite("smm-spielfrei"), "u", 2026)
  end

  def test_saisonliste_fehlt
    assert_raises(Fehler) { fehlende_saisons("sgm", {}, "u", 2026) }
  end

  def test_veroeffentlichte_runde_ist_der_hoechste_rundenbericht
    Dir.mktmpdir do |root|
      t = team("sgm", 2027, 1)
      assert_equal 0, veroeffentlichte_runde(t, root)
      dir = File.join(root, "_includes", "sgm", "2027", "sg1")
      FileUtils.mkdir_p(dir)
      %w[bericht-r2.md bericht-r10.md bericht-r3.md notiz.md].each { |f| File.write(File.join(dir, f), "") }
      assert_equal 10, veroeffentlichte_runde(t, root)
    end
  end

  def test_hinweis_wenn_die_seite_swisschess_voraus_ist
    t = team("sgm", 2027, 1)
    hinweis = rueckstand_hinweis(t, 2, 3)
    assert_match "SGM 2027 St. Gallen 1: HINWEIS: die Seite zeigt Runde 3, swisschess hat erst 2 Runden", hinweis
    assert_match "Zwischentabelle veraltet", hinweis
    assert_nil rueckstand_hinweis(t, 3, 3)
    assert_nil rueckstand_hinweis(t, 3, 2)
    assert_nil rueckstand_hinweis(t, 0, 0)
  end

  def test_halbe_punkte_bleiben_zahlen
    assert_equal "34", zahl(34.0)
    assert_equal "26.5", zahl(26.5)
  end

  def test_jede_mannschaftsseite_nennt_ihre_gruppe
    liste = teams
    refute_empty liste
    liste.each { |t| refute_empty t.liga, t.label; refute_empty t.gruppe, t.label }
  end
end
