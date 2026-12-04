"""Check both ends of the 15-crossing 13n3370 witness with Reidemeister moves.

Run with regina==7.4.1 and 3370-diagrammatic.json alongside this script.
Input crossing numbers are zero-based in the diagram immediately before each
move. A common signature excludes reflection; the knot may be unoriented.
"""
import json
from pathlib import Path
import regina

def replay(diagram, moves):
    current=regina.Link(diagram)
    for op,*a in moves:
        if not a or any(type(v)!=int for v in a) or not 0<=a[0]<current.size():
            raise ValueError('Invalid move coordinates')
        if op=='r1' and len(a)==1:
            nxt=current.withR1(current.crossing(a[0]))
        elif op=='r2' and len(a)==1:
            nxt=current.withR2(current.crossing(a[0]))
        elif op=='r3' and len(a)==2 and a[1] in (0,1):
            nxt=current.withR3(current.crossing(a[0]),a[1])
        elif op=='r2up' and len(a)==6 and 0<=a[3]<current.size() and all(a[i] in (0,1) for i in (1,2,4,5)):
            p,u,s,q,v,t=a
            nxt=current.withR2(current.crossing(p).strand(u),s,current.crossing(q).strand(v),t)
        else:raise ValueError(f'Unknown move: {op,a}')
        if nxt is None:raise ValueError(f'Illegal move: {op,a}')
        current=nxt
    return current

def main(path):
    cert=json.loads(path.read_text())
    source=regina.Link.tightDecoding(cert['fromEncoding'])
    reference=regina.Link.fromPD(cert['referencePD'])
    if (source.countComponents(),source.size(),reference.countComponents(),reference.size())!=(1,15,1,13):
        raise ValueError('Unexpected inputs')
    a=replay(source,cert['fromMoves']);b=replay(reference,cert['referenceMoves'])
    if a.size()!=13 or a.sig(False)!=b.sig(False) or a.sig(False)!=cert['meetingSignatureWithoutReflection']:
        raise ValueError('Reidemeister paths end on different signed diagrams')
    sites=cert['switches']
    if len(sites)!=2 or len(set(sites))!=2 or any(type(i)!=int or not 0<=i<source.size() for i in sites):
        raise ValueError('Expected two distinct crossing indices')
    for i in sites:source.change(source.crossing(i))
    end=replay(source,cert['afterSwitches'])
    if end.size()!=0 or end.countComponents()!=1:raise ValueError('Endpoint is not one circle')
    print(f'{len(cert["fromMoves"])} and {len(cert["referenceMoves"])} moves to a common source diagram; '
          f'switches {sites}; {len(cert["afterSwitches"])} moves to one circle.')

if __name__=='__main__':main(Path(__file__).with_name('3370-diagrammatic.json'))
