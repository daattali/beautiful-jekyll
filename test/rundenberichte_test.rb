# frozen_string_literal: true

# Tests for script/lib/rundenberichte.rb, the Rundenbericht check of script/check. Each test builds a
# small site in a temporary directory. Run: ruby test/rundenberichte_test.rb (script/check runs it).

require "minitest/autorun"
require "tmpdir"
require "fileutils"
require_relative "../script/lib/rundenberichte"

class RundenberichteTest < Minitest::Test
  BERICHT = "_includes/sgm/2027/sg2/bericht-r1.md"
  SEITE = "sgm/2027/sg2/index.md"
  EINGEBUNDEN = "## 1. Runde\n\n{% include sgm/2027/sg2/bericht-r1.md %}\n"

  def match(titel: "St. Gallen 2 - Réti 2 (2.5 - 1.5)", kopf: "2½-1½", bretter: %w[1-0 ½-½ 0-1 1-0])
    zeilen = bretter.each_with_index.map { |r, i| "| #{i + 1} | A (2000) | B (1900) | #{r} |\n" }
    "### #{titel}\n\n| Brett | St. Gallen 2 | Réti 2 | #{kopf} |\n| --- | --- | --- | --- |\n#{zeilen.join}"
  end

  def problems(bericht, seite = EINGEBUNDEN)
    Dir.mktmpdir do |dir|
      { BERICHT => bericht, SEITE => seite }.each do |pfad, text|
        next if text.nil?

        FileUtils.mkdir_p(File.join(dir, File.dirname(pfad)))
        File.write(File.join(dir, pfad), text)
      end
      Rundenberichte.problems(dir)
    end
  end

  def test_stimmiger_bericht_besteht
    assert_empty problems(match)
  end

  def test_halbe_punkte_als_dezimalzahl_im_kopf_bestehen
    assert_empty problems(match(kopf: "2.5-1.5"))
  end

  def test_forfait_mit_vermerk_zaehlt
    assert_empty problems(match(titel: "St. Gallen 2 - Réti 2 (2 - 1)", kopf: "2-1", bretter: ["1-0 FF", "0-1", "0-0", "1-0"]))
  end

  def test_leere_spielerzelle_faellt_auf
    bericht = match.sub("| 4 | A (2000) |", "| 4 |  |")
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2 (2.5 - 1.5)», Brett 4: Spieler fehlt (bei einem Forfait «FF» eintragen)"],
                 problems(bericht)
  end

  def test_forfait_als_ff_besteht
    assert_empty problems(match.sub("| 4 | A (2000) |", "| 4 | FF |"))
  end

  def test_falsche_brettsumme_faellt_auf
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2 (3 - 1)»: die Bretter ergeben 2.5-1.5, nicht 3-1"],
                 problems(match(titel: "St. Gallen 2 - Réti 2 (3 - 1)", kopf: "3-1"))
  end

  def test_falscher_tabellenkopf_faellt_auf
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2 (2.5 - 1.5)»: der Tabellenkopf sagt «2½-½», nicht 2.5-1.5"],
                 problems(match(kopf: "2½-½"))
  end

  def test_unlesbares_brettresultat_faellt_auf
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2 (2.5 - 1.5)», Brett 2: Resultat «1-1» unlesbar"],
                 problems(match(bretter: %w[1-0 1-1 0-1 1-0]))
  end

  def test_unmoegliches_brettresultat_faellt_auf
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2 (2 - 1.5)», Brett 2: Resultat «½-0» unlesbar"],
                 problems(match(titel: "St. Gallen 2 - Réti 2 (2 - 1.5)", kopf: "2-1½", bretter: %w[1-0 ½-0 0-1 ½-½]))
  end

  def test_zweite_tabelle_im_text_zaehlt_nicht
    rangliste = "\nZwischenstand:\n\n| Rang | Club | MP |\n| --- | --- | --- |\n| 1 | Wil 1 | 4 |\n"
    assert_empty problems(match + rangliste)
  end

  def test_bretter_ohne_match_ueberschrift_fallen_auf
    ohne = match.sub("### ", "## ")
    assert_equal ["#{BERICHT}: Brettresultate ohne Überschrift «### Heim - Gast (a - b)»"], problems(ohne)
  end

  def test_include_mit_anderer_schreibweise_besteht
    assert_empty problems(match, "{%- include  sgm/2027/sg2/bericht-r1.md -%}\n")
  end

  def test_ueberschrift_ohne_resultat_faellt_auf
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Réti 2»: kein Resultat «(a - b)» am Ende der Überschrift"],
                 problems(match(titel: "St. Gallen 2 - Réti 2"))
  end

  def test_spielfrei_ohne_tabelle_besteht
    assert_empty problems("### St. Gallen 2 (spielfrei)\n")
  end

  def test_jeder_match_eines_berichts_wird_geprueft
    zweiter = match(titel: "St. Gallen 2 - Wil 1 (0 - 4)", kopf: "0-4")
    assert_equal ["#{BERICHT}: «St. Gallen 2 - Wil 1 (0 - 4)»: die Bretter ergeben 2.5-1.5, nicht 0-4"],
                 problems("#{match}\nText des Teamcaptains.\n\n#{zweiter}")
  end

  def test_nicht_eingebundener_bericht_faellt_auf
    assert_equal ["#{BERICHT}: nicht eingebunden in #{SEITE}"], problems(match, "# St. Gallen 2\n")
  end

  def test_fehlende_seite_faellt_auf
    assert_equal ["#{BERICHT}: nicht eingebunden in #{SEITE}"], problems(match, nil)
  end
end
