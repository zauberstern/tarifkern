# 0008 Data: PLZ↔district crosswalk and Zensus priors per PLZ

Staged but not yet joined: `bka_burglary` (by district key) and the three Zensus 1 km grids. Build a PLZ→district mapping and a 1 km cell→PLZ mapping (point in polygon on the PLZ geometry already fetched), then seed `public_reference_plz_profile` (burglary rate, share of pre-1949 buildings, dominant heating, mean rent). No verified open crosswalk was found; derive it from geometry and document the method.
