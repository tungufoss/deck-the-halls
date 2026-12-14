"""Ensure the default local workflow and historical publication mode stay distinct."""
import sys
import unittest
from unittest.mock import patch
from deck_the_halls.cli import main


class CliTests(unittest.TestCase):
    def command(self, *args):
        with patch.object(sys, 'argv', ['deck-the-halls', *args]), patch('deck_the_halls.cli.subprocess.run') as run:
            main()
        return run.call_args.args[0]

    def test_default_network_warmup(self):
        command = self.command('solve', '--scenario', 'B')
        self.assertIn('--network', command)
        self.assertNotIn('--cold-start', command)
        self.assertNotIn('--candidate-only', command)

    def test_candidate_only_is_explicit(self):
        command = self.command('solve', '--candidate-only', '--all')
        self.assertIn('--candidate-only', command)
        self.assertNotIn('--network', command)

    def test_cold_start_and_geometry_review(self):
        self.assertIn('--cold-start', self.command('solve', '--cold-start'))
        self.assertEqual(self.command('review')[1], 'geometry-review.mjs')


if __name__ == '__main__':
    unittest.main()
